import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createServer } from 'node:http'

import {
  MAX_BODY_BYTES,
  createPanelApi,
  isTrustedRequest,
  readJsonBody,
} from '../lib/panel.js'

function mockResponse() {
  const out = { code: null, headers: null, body: null, ended: false }
  return {
    out,
    writeHead(code, headers) {
      out.code = code
      out.headers = headers
    },
    end(body) {
      out.ended = true
      out.body = JSON.parse(body)
    },
  }
}

function mockRequest({ headers = { host: '127.0.0.1:19387' }, method = 'GET' } = {}) {
  const req = new EventEmitter()
  req.headers = headers
  req.method = method
  req.url = '/memvault/api/status'
  req.destroyed = false
  req.resumed = false
  req.destroy = () => { req.destroyed = true }
  req.resume = () => { req.resumed = true }
  return req
}

test('fallback trust accepts normalized loopback HTTP(S) origins', () => {
  const accepted = [
    { host: '127.0.0.1:19387', origin: 'http://127.0.0.1:19387' },
    { host: '127.0.0.1', origin: 'http://127.0.0.1:80' },
    { host: '127.0.0.1:80', origin: 'http://127.0.0.1' },
    { host: '127.0.0.1:443', origin: 'https://127.0.0.1' },
    { host: '127.0.0.1', origin: 'https://127.0.0.1:443' },
    { host: 'LOCALHOST:80', origin: 'HTTP://localhost:80/' },
    { host: 'localhost:443', origin: 'https://LOCALHOST' },
    { host: '[::1]:49745', origin: 'http://[::1]:49745' },
    { host: '[::1]', origin: 'https://[::1]:443' },
    { host: '127.0.0.2:49745', origin: 'http://127.0.0.2:49745' },
    { host: '127.0.0.2', origin: 'http://127.0.0.2' },
    { host: 'localhost' },
  ]
  for (const headers of accepted) {
    assert.equal(isTrustedRequest(headers), true, JSON.stringify(headers))
  }
})

test('fallback trust rejects foreign, non-HTTP(S), mismatched-port and cross-site requests', () => {
  const rejected = [
    {},
    { host: 'evil.example' },
    { host: '127.0.0.1:19387', origin: 'http://evil.example:19387' },
    { host: '127.0.0.1:19387', origin: 'ftp://127.0.0.1:19387' },
    { host: '127.0.0.1:80', origin: 'https://127.0.0.1' },
    { host: '127.0.0.1:443', origin: 'http://127.0.0.1' },
    { host: '127.0.0.1', origin: 'http://127.0.0.1:443' },
    { host: '127.0.0.1:19387', origin: 'http://user@127.0.0.1:19387' },
    { host: '127.0.0.1:19387', origin: 'http://127.0.0.1:19387/path' },
    { host: '127.0.0.1:19387', 'sec-fetch-site': 'Cross-Site' },
  ]
  for (const headers of rejected) {
    assert.equal(isTrustedRequest(headers), false, JSON.stringify(headers))
  }
})

test('createPanelApi uses fallback trust when no rejection callback is supplied', async () => {
  let statusCalls = 0
  const api = createPanelApi({ status: () => { statusCalls += 1; return { read: {} } }, refresh: () => ({}) })

  const deniedReq = mockRequest({ headers: { host: 'evil.example' } })
  const deniedRes = mockResponse()
  await api.status(deniedReq, deniedRes)
  assert.equal(deniedRes.out.code, 403)
  assert.equal(deniedRes.out.body.ok, false)
  assert.equal(statusCalls, 0)

  const allowedReq = mockRequest({ headers: { host: '127.0.0.2:19387', origin: 'http://127.0.0.2:19387' } })
  const allowedRes = mockResponse()
  await api.status(allowedReq, allowedRes)
  assert.equal(allowedRes.out.code, 200)
  assert.equal(statusCalls, 1)
})

test('requestRejection runs first and returns 401/403 without invoking the route', async () => {
  for (const code of [401, 403]) {
    let statusCalls = 0
    const api = createPanelApi({
      status: () => { statusCalls += 1; return {} },
      refresh: () => ({}),
      requestRejection: () => code,
    })
    const req = mockRequest({ headers: { host: 'evil.example' } })
    const res = mockResponse()
    await api.status(req, res)
    assert.equal(res.out.code, code)
    assert.equal(res.out.body.ok, false)
    assert.equal(statusCalls, 0)
  }
})

test('requestRejection undefined admits requests the loopback fallback would reject', async () => {
  const api = createPanelApi({
    status: () => ({ read: {} }),
    refresh: () => ({}),
    requestRejection: () => undefined,
  })
  const req = mockRequest({ headers: { host: 'trusted.example', origin: 'https://trusted.example' } })
  const res = mockResponse()
  await api.status(req, res)
  assert.equal(res.out.code, 200)
})

test('readJsonBody counts UTF-8 bytes for Chinese and emoji bodies', async () => {
  for (const text of ['中'.repeat(30_000), '😀'.repeat(20_000)]) {
    assert.ok(Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES)
    assert.ok(text.length < MAX_BODY_BYTES)
    const req = mockRequest()
    const reading = readJsonBody(req)
    req.emit('data', Buffer.from(`{"text":"${text}"}`, 'utf8'))
    req.emit('end')
    assert.deepEqual(await reading, { tooLarge: true })
    assert.equal(req.destroyed, false)
  }
})

test('readJsonBody accepts a body exactly at the byte limit and preserves split UTF-8', async () => {
  const exact = Buffer.alloc(MAX_BODY_BYTES, 0x20)
  const exactReq = mockRequest()
  const exactReading = readJsonBody(exactReq)
  exactReq.emit('data', exact)
  exactReq.emit('end')
  assert.deepEqual(await exactReading, { body: {} })

  const body = Buffer.from('{"text":"中文😀"}', 'utf8')
  const splitReq = mockRequest()
  const splitReading = readJsonBody(splitReq)
  const emojiStart = body.indexOf(Buffer.from('😀', 'utf8'))
  splitReq.emit('data', body.subarray(0, emojiStart + 1))
  splitReq.emit('data', body.subarray(emojiStart + 1))
  splitReq.emit('end')
  assert.deepEqual(await splitReading, { body: { text: '中文😀' } })
})

test('readJsonBody drains oversized requests without destroying them', async () => {
  const req = mockRequest()
  const reading = readJsonBody(req)
  req.emit('data', Buffer.alloc(MAX_BODY_BYTES + 1, 0x20))
  assert.deepEqual(await reading, { tooLarge: true })
  assert.equal(req.destroyed, false)
  assert.equal(req.resumed, true)
  req.emit('data', Buffer.from('still draining'))
  req.emit('end')
})

test('readJsonBody reports aborted requests', async () => {
  const req = mockRequest()
  const reading = readJsonBody(req)
  req.emit('data', Buffer.from('{"partial":'))
  req.emit('aborted')
  assert.deepEqual(await reading, { error: 'body read aborted' })
})

test('a real HTTP client receives 413 for an oversized reindex body', async (t) => {
  let reindexCalls = 0
  const api = createPanelApi({
    status: () => ({}),
    refresh: () => ({}),
    reindex: () => { reindexCalls += 1; return { ok: true, report: {} } },
  })
  const server = createServer((req, res) => { void api.reindex(req, res) })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const { port } = server.address()
  const response = await fetch(`http://127.0.0.1:${port}/memvault/api/reindex`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '中'.repeat(30_000),
  })
  assert.equal(response.status, 413)
  assert.equal((await response.json()).ok, false)
  assert.equal(reindexCalls, 0)
})

test('reindex returns 413 for oversized bodies and never invokes the writer', async () => {
  let reindexCalls = 0
  const api = createPanelApi({
    status: () => ({}),
    refresh: () => ({}),
    reindex: () => { reindexCalls += 1; return { ok: true, report: {} } },
  })
  const req = mockRequest({ method: 'POST' })
  const res = mockResponse()
  const handling = api.reindex(req, res)
  req.emit('data', Buffer.from(`{"text":"${'中'.repeat(30_000)}"}`, 'utf8'))
  req.emit('data', Buffer.from('trailing'))
  req.emit('end')
  await handling
  assert.equal(res.out.code, 413)
  assert.equal(res.out.body.ok, false)
  assert.equal(res.out.ended, true)
  assert.equal(req.destroyed, false)
  assert.equal(req.resumed, true)
  assert.equal(reindexCalls, 0)
})

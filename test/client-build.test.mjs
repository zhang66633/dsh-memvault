import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { CLIENT_SOURCE_FILES, buildClientSource, wrapClientBundle } from '../scripts/build-client.mjs'

test('client modules are merged in dependency order with the entry point last', () => {
  assert.deepEqual(CLIENT_SOURCE_FILES, [
    'locale.js',
    'shared.js',
    'poller.js',
    'timeline.js',
    'tool-cards.js',
    'board.js',
    'structure.js',
    'memories.js',
    'proposals.js',
    'panel.js',
    'index.js',
  ])
  const source = buildClientSource()
  let cursor = -1
  for (const file of CLIENT_SOURCE_FILES) {
    const marker = `// ── src/client/${file}`
    const next = source.indexOf(marker, cursor + 1)
    assert.ok(next > cursor, `${file} must appear in the declared order`)
    cursor = next
  }
  assert.match(source, /require\('react'\)/)
  assert.doesNotMatch(source, /require\('(?!react')[^']+'\)/)
  assert.doesNotMatch(source, /^\s*import\s/m)
})

test('every static translation key exists in both dictionaries and UI modules contain no Chinese literals', () => {
  const sandbox = { Intl, Date, Math, Number, String, Object, Set, console }
  sandbox.globalThis = sandbox
  runInNewContext(readFileSync(new URL('../src/client/locale.js', import.meta.url), 'utf8'), sandbox)
  const dictionaries = sandbox.MV.LOCALE
  assert.deepEqual(Object.keys(dictionaries.zh).sort(), Object.keys(dictionaries.en).sort())
  for (const file of readdirSync(new URL('../src/client/', import.meta.url))) {
    if (!file.endsWith('.js') || file === 'locale.js') continue
    const source = readFileSync(new URL(`../src/client/${file}`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /[\u4e00-\u9fff]/, `${file} must route Chinese copy through memvault locale keys`)
    for (const match of source.matchAll(/\bt\('([^']+)'/g)) {
      assert.ok(Object.hasOwn(dictionaries.zh, match[1]), `${file}: missing zh key ${match[1]}`)
      assert.ok(Object.hasOwn(dictionaries.en, match[1]), `${file}: missing en key ${match[1]}`)
    }
  }
})

test('the ModuleLoader envelope keeps the dsh-memvault bundle id and source freshness digest', () => {
  const source = buildClientSource()
  const bundled = wrapClientBundle(source)
  assert.match(bundled, /window\.__ModuleLoader__\.load\(\{ id: "dsh-memvault", factory: \(require\) =>/)
  assert.match(bundled, /source-sha256: [a-f0-9]{16}/)
  assert.equal(readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8'), bundled)
})

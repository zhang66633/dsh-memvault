import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { CoreStore } from '../lib/core/store.js'
import { readMemoriesProvenanceBatch, readMemoryProvenance } from '../lib/core/panel-read.js'

test('batch provenance matches single reads through one bounded result shape', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'memvault-provenance-batch-'))
  const dbPath = join(dir, 'memvault.db')
  const store = new CoreStore(dbPath)
  t.after(() => { store.close(); rmSync(dir, { recursive: true, force: true }) })

  const first = store.addMemory({ userId: 'u1', text: '第一条记忆。' })
  const second = store.addMemory({ userId: 'u1', text: '第二条记忆。' })
  const third = store.addMemory({ userId: 'u1', text: '第三条记忆。' })
  store.supersede(first.id, { text: '第一条记忆已更新。' })
  store.addRelation(first.id, second.id, 'related', 0.8)
  store.addRelation(third.id, first.id, 'contradicts', 0.4)

  const ids = [first.id, second.id, third.id, 'missing']
  const batch = readMemoriesProvenanceBatch({ dbPath, ids })
  assert.equal(batch.size, ids.length)
  for (const id of ids) assert.deepEqual(batch.get(id), readMemoryProvenance({ dbPath, id }))
  assert.equal(batch.get(first.id).history.length, 2)
  assert.equal(batch.get(first.id).relations.length, 2)
  assert.equal(batch.get('missing').missing, true)
})

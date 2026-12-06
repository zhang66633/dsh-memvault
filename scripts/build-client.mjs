/**
 * dsh-memvault — client bundle build (zero dependencies, no bundler).
 *
 * The DSH client module system materializes a bundle as
 * `window.__ModuleLoader__.load({ id, factory: (require) => exports })`.
 * Source modules are plain factory-body fragments concatenated in the explicit
 * order below; the only runtime import remains the host-seeded React module.
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = new URL('..', import.meta.url)
const { name: id } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))

/** Dependency order is part of the bundle contract and covered by client-build.test.mjs. */
export const CLIENT_SOURCE_FILES = [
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
]

/** Concatenate the factory-body modules without introducing a module system. */
export function buildClientSource(sourceRoot = root) {
  return CLIENT_SOURCE_FILES.map((file) => {
    const source = readFileSync(new URL(`src/client/${file}`, sourceRoot), 'utf8')
    return `// ── src/client/${file} ${'─'.repeat(Math.max(1, 60 - file.length))}\n${source.replace(/\n?$/, '\n')}`
  }).join('\n')
}

/** Wrap the factory body in the ModuleLoader envelope; also the freshness check's reference. */
export function wrapClientBundle(source, bundleId = id) {
  const digest = createHash('sha256').update(source).digest('hex').slice(0, 16)
  return [
    `window.__ModuleLoader__.load({ id: ${JSON.stringify(bundleId)}, factory: (require) => { var module = { exports: {} }; var exports = module.exports;`,
    `// generated from src/client/* by scripts/build-client.mjs — do not edit`,
    `// source-sha256: ${digest}`,
    source.replace(/\n?$/, '\n'),
    `return module.exports; } });`,
    `//# sourceSHA256=${digest}`,
    '',
  ].join('\n')
}

const source = buildClientSource(root)
const wrapped = wrapClientBundle(source)
const outPath = fileURLToPath(new URL('lib/client.js', root))

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(outPath, wrapped, 'utf8')
  console.log(`built lib/client.js (bundle id "${id}", ${wrapped.length} bytes)`)
}

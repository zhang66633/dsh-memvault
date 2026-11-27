/**
 * Smoke test for the *package contract* — the part DSH reads before it ever
 * runs plugin code. No DSH and no database involved.
 *
 *   node scripts/smoke-package.mjs
 *
 * What it pins down (each rule comes from `@deepseek-ai/dsh-package-manifest`
 * and `@deepseek-ai/dsh-app-boot`, both verified against the shipped runtime):
 *
 *   - `package.json` carries `name` + `version` (the only required fields).
 *   - `dsh.bundle.patch` names a file that exists; a bundle without a loadable
 *     patch is listed as `not-a-bundle` / skipped by the launcher.
 *   - the patch row's `name`, the package name and the module's exported `name`
 *     agree. A mismatch makes the row resolve to nothing, and the failure looks
 *     exactly like "memory silently stopped being injected".
 *   - only `@deepseek-ai/dsh` / `@deepseek-ai/dsh-*` peers are compatibility
 *     checked, and a missing declaration imposes no constraint at all — so the
 *     declarations that exist are checked for the right package family.
 *   - `engines.dsh` decides alone when present, so it must agree with every DSH
 *     peer, and the range must cover the 0.2.1 and the whole 0.2.2 pre-release
 *     lines (rc.1 … rc.5) for readers that do not pass `includePrerelease`.
 *   - `engines.node` names the floor the verified DSH release itself enforces
 *     (Node 24.9), which is also the first line with `DatabaseSync` timeouts.
 *   - `files[]` names real paths, otherwise a published tarball silently lacks
 *     the patch or the docs.
 */
import { readFileSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const failures = []
function check(label, ok, detail = '') {
  console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${label}${detail ? ` -- ${detail}` : ''}`)
  if (!ok) failures.push(label)
}
function skip(label, reason) {
  console.log(`  [SKIP] ${label} -- ${reason}`)
}

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

// ── manifest essentials ──────────────────────────────────────────────────────
check('manifest declares name and version', typeof pkg.name === 'string' && !!pkg.version,
  `${pkg.name}@${pkg.version}`)
check('package name is publishable and unscoped', /^[a-z0-9][a-z0-9._-]*$/.test(pkg.name ?? ''), pkg.name)
check('type is module (the plugin is plain ESM)', pkg.type === 'module')
check('main points at a real file', existsSync(join(root, pkg.main ?? '')), pkg.main)
check('every exports target exists',
  Object.values(pkg.exports ?? {}).filter((v) => typeof v === 'string' && v.startsWith('.'))
    // A wildcard export is a pattern, not a path: at least one file must match, or
    // the locale/icon resource the Plugin Manager reads is silently absent.
    .every((v) => v.includes('*')
      ? existsSync(join(root, v.split('*')[0]))
      : existsSync(join(root, v)) || v === './package.json'))
check('declares no runtime dependencies (node: builtins only)',
  Object.keys(pkg.dependencies ?? {}).length === 0)
check('every files[] entry exists', (pkg.files ?? []).every((f) => existsSync(join(root, f))),
  (pkg.files ?? []).join(', '))

// ── bundle declaration ──────────────────────────────────────────────────────
const patchRel = pkg.dsh?.bundle?.patch
check('declares dsh.bundle.patch', typeof patchRel === 'string', String(patchRel))
check('the patch file exists', !!patchRel && existsSync(join(root, patchRel)), String(patchRel))

const patch = patchRel && existsSync(join(root, patchRel)) ? readFileSync(join(root, patchRel), 'utf8') : ''
const rowNames = [...patch.matchAll(/^\s*name:\s*['"]?([^'"\n]+)['"]?\s*$/gm)].map((m) => m[1].trim())
check('the patch inserts exactly one row, by module name', rowNames.length === 1, rowNames.join(', '))
check('patch row name === package name', rowNames[0] === pkg.name, `${rowNames[0]} vs ${pkg.name}`)

const mod = await import('../lib/index.js')
check('exported plugin name === package name', mod.name === pkg.name, `${mod.name} vs ${pkg.name}`)
check('exports inject[] naming only DSH services',
  Array.isArray(mod.inject) && mod.inject.length > 0 && mod.inject.every((s) => typeof s === 'string'),
  (mod.inject ?? []).join(', '))
check('exports an apply() function', typeof mod.apply === 'function')

// The client bundle carries its own copy of the plugin identity: the ModuleLoader
// envelope's `id` must be the package name, or the host's served bundle cannot be
// matched to the row that requests it.
const clientBundle = readFileSync(join(root, pkg.exports['./client']), 'utf8')
const bundleId = /__ModuleLoader__\.load\(\{\s*id:\s*"([^"]+)"/.exec(clientBundle)?.[1]
check('client bundle id === package name', bundleId === pkg.name, `${bundleId} vs ${pkg.name}`)
check('client bundle is a factory envelope, not an ES module',
  clientBundle.includes('factory: (require)') && !/^\s*export\s/m.test(clientBundle))

// ── compatibility declaration ───────────────────────────────────────────────
const peers = Object.keys(pkg.peerDependencies ?? {})
const checkedFamilies = peers.filter((n) => n === '@deepseek-ai/dsh' || n.startsWith('@deepseek-ai/dsh-'))
check('declares at least one compatibility-checked DSH peer',
  checkedFamilies.length > 0, checkedFamilies.join(', ') || '(none — no constraint is enforced)')
check('every injected service has a declared DSH peer',
  mod.inject.every((service) => peers.includes(`@deepseek-ai/dsh-${service.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`)),
  peers.join(', '))
check('declares the Schemastery peer the Config schema is built from',
  peers.includes('@deepseek-ai/schemastery'), peers.join(', '))
// The Loader reads `Config` off the plugin module. It is `undefined` outside a DSH
// runtime (that is the documented fallback), so the contract to pin is that the
// name exists and the schema module ships.
check('exports a Config name for the Loader to read', 'Config' in mod,
  mod.Config === undefined ? 'undefined here (no DSH runtime), which the Loader accepts' : `type=${mod.Config?.type}`)
check('the schema module ships in the package', (pkg.files ?? []).includes('lib'))
check('a config spec exists as the single source of defaults',
  existsSync(join(root, 'lib/config.js')) && typeof mod.DEFAULT_EXTRACT === 'object')
check('peer ranges are non-empty strings',
  Object.values(pkg.peerDependencies ?? {}).every((r) => typeof r === 'string' && r.trim() !== ''))
check('DshPackageManifest format version declared', pkg.dsh?.manifestVersion === 1)

// ── one host range, three readers ───────────────────────────────────────────
// The host gate (`dsh-app-boot`'s `evaluatePluginCompatibility`) reads
// `engines.dsh` first and only falls back to the `@deepseek-ai/dsh*` peers. Both
// sides call `semver.satisfies(runtime, range, { includePrerelease: true })`,
// but not every reader does: npm/pnpm peer resolution and dsh-market's discovery
// preflight are allowed to be stricter, and a bare `>=0.2.0-rc.1 <0.3.0-0` does
// NOT match `0.2.1-rc.3` there (a prerelease only matches a comparator on its own
// major.minor.patch tuple, and none mentions 0.2.1). The `>=0.2.1-0 <0.3.0-0`
// arm exists for exactly that; verified with semver 7.8.5 both ways. The three
// strings must stay identical — they describe one requirement, and drift between
// them is how "compatible" turns into a guess.
const DSH_RANGE = pkg.engines?.dsh
const dshPeers = Object.entries(pkg.peerDependencies ?? {})
  .filter(([name]) => name === '@deepseek-ai/dsh' || name.startsWith('@deepseek-ai/dsh-'))
check('declares engines.dsh, which the host gate reads before peers',
  typeof DSH_RANGE === 'string' && DSH_RANGE.trim() !== '', String(DSH_RANGE))
check('engines.dsh covers the 0.2.1 prerelease line for strict matchers',
  typeof DSH_RANGE === 'string' && DSH_RANGE.includes('>=0.2.1-0 <0.3.0-0'))
check('every DSH peer declares the same host range as engines.dsh',
  dshPeers.length > 0 && dshPeers.every(([, range]) => range === DSH_RANGE),
  dshPeers.map(([name]) => name).join(', '))

// The range is a promise about which host builds may run this plugin. A bare
// `>=0.2.1-0 <0.3.0-0` does NOT match a 0.2.2 prerelease when `includePrerelease`
// is off — semver only admits a prerelease through a comparator on its own
// major.minor.patch tuple — and npm/pnpm peer resolution plus dsh-market's
// discovery preflight are strict. So the 0.2.2 arm is what makes the declaration
// true for a 0.2.2 host, and it covers that whole line (rc.1 through rc.5 and the
// stable release); verify it with the same semver the runtime ships.
{
  const probe = createRequire(join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'profiles', 'node_modules') + '/')
  let semver = null
  try { semver = probe('semver') } catch { semver = null }
  if (semver === null) {
    skip('the declared host range matches 0.2.2 prereleases under strict semver',
      'no semver under the profile node_modules')
  } else {
    const must = [
      '0.2.1', '0.2.1-rc.3',
      '0.2.2-rc.1', '0.2.2-rc.3', '0.2.2-rc.4', '0.2.2-rc.5', '0.2.2', '0.2.3',
    ]
    const mustNot = ['0.1.9', '0.3.0-rc.1', '1.0.0']
    const strictOk = must.every((v) => semver.satisfies(v, DSH_RANGE))
      && mustNot.every((v) => !semver.satisfies(v, DSH_RANGE))
    check('the declared host range matches 0.2.2 prereleases under strict semver',
      strictOk, `${must.filter((v) => !semver.satisfies(v, DSH_RANGE)).join(', ')} rejected`)
    check('the declared host range still rejects 0.3 prereleases with includePrerelease',
      !semver.satisfies('0.3.0-rc.1', DSH_RANGE, { includePrerelease: true }))

    // DSH 0.2.2 runs on Node 24.9+ (upgrade guide v0.2.1-rc.2/node-24), and this
    // plugin uses Node 24's `DatabaseSync(path, { timeout })`. Declaring the floor
    // the host itself enforces keeps "supported" from meaning "never executed".
    const NODE_RANGE = pkg.engines?.node
    check('engines.node matches the Node floor of the verified DSH release',
      typeof NODE_RANGE === 'string'
      && semver.satisfies('24.9.0', NODE_RANGE)
      && semver.satisfies(process.versions.node, NODE_RANGE)
      && !semver.satisfies('22.13.0', NODE_RANGE),
      `${NODE_RANGE} vs running ${process.versions.node}`)
  }
}

// ── the browser half ────────────────────────────────────────────────────────
// `dsh.client` is parsed by @deepseek-ai/dsh-client-modules, which reads
// `platform` (must be the string 'web') and the optional `external` list; any
// other key there is inert. A declared client half needs a built `./client`
// export to serve, because the host serves built bundles.
check('declares the browser half as a web client',
  pkg.dsh?.client?.platform === 'web', JSON.stringify(pkg.dsh?.client ?? null))
check('the client half has an exports entry', typeof pkg.exports?.['./client'] === 'string', String(pkg.exports?.['./client']))
check('the built client bundle exists (host serves built bundles)',
  typeof pkg.exports?.['./client'] === 'string' && existsSync(join(root, pkg.exports['./client'])))
check('the client source ships too, so the bundle can be rebuilt',
  (pkg.files ?? []).includes('src') && existsSync(join(root, 'src/client/index.js')))
check('the build script is declared', typeof pkg.scripts?.build === 'string', String(pkg.scripts?.build))

// ── the plugin must not need a client half to work ──────────────────────────
check('the client half declares no unneeded externals',
  pkg.dsh?.client?.external === undefined || pkg.dsh.client.external.length === 0)

// ── panel UI guards (source level) ──────────────────────────────────────────
// The panel is browser code, so Node tests cannot exercise it; these two pin the
// fixes for the 2026-09-29 field report against a silent revert:
//   1. flagging a row must refresh the 待复核 card in the same view
//      (the queue refetches on this token, so the bump has to sit in the flag
//      handler — it used to exist only in the replay path);
//   2. the queue itself must offer a way to clear a mark, instead of forcing the
//      user to leave the view and toggle it in the browse list.
const clientSource = readFileSync(join(root, 'src/client/index.js'), 'utf8')
const flagHandler = /const flagRow = async[\s\S]*?\n  \}/.exec(clientSource)?.[0] ?? ''
check('flagging refreshes the review card in place',
  flagHandler.includes('setData(') && flagHandler.includes('setReviewToken((n) => n + 1)'),
  flagHandler ? 'flag handler found' : 'flag handler not found')
check('the built bundle offers un-flagging from the review queue',
  clientBundle.includes('取消标记') && existsSync(join(root, pkg.exports['./client'])))
check('the built bundle carries the structure view',
  clientBundle.includes('/memvault/api/structure') && clientBundle.includes('关系图'))
check('the built bundle carries the vector backfill entry',
  clientBundle.includes('向量回填') && clientBundle.includes('检查缺口') && clientBundle.includes('/memvault/api/reindex'))

check('the built bundle reports what the window dropped',
  clientBundle.includes('窗口丢弃') && clientBundle.includes('超上限'))

check('the built bundle keeps the path map behind one toggle',
  clientBundle.includes('存储与注入') && clientBundle.includes('路径、窗口与自检'))

// ── absolute paths only where they are allowed to be ─────────────────────────
// A hard-coded disk is how "works on my machine" starts. Four files may contain one,
// each for a stated reason; anything else fails here rather than on someone else's
// machine:
//   lib/config.js      the discovery *candidates* (searched, never assumed)
//   cordis.patch.yml   the shipped example configuration, annotated as such
//
// The pattern requires a non-alphanumeric (or the start) before the letter: the first
// version matched `http://` and flagged three harmless URL constructions in panel.js.
const DRIVE_PATH = /(^|[^A-Za-z0-9])[A-Za-z]:[\\/]/
check('the path guard does not mistake a URL scheme for a drive letter',
  !DRIVE_PATH.test('http://localhost') && !DRIVE_PATH.test('https://example.com/x')
  && DRIVE_PATH.test('D:/x') && DRIVE_PATH.test("'C:\\Users\\x'"))

const ALLOWED_ABSOLUTE_PATH_FILES = ['lib/config.js', 'cordis.patch.yml']
const SOURCE_FILES = [
  'lib/config.js', 'lib/blocks.js', 'lib/index.js', 'lib/panel.js',
  'lib/structure.js', 'lib/extract.js', 'lib/window.js', 'lib/flags.js',
  'lib/core/store.js', 'lib/core/pipeline.js', 'lib/core/panel-read.js', 'lib/core/block-write.js',
  'src/client/index.js', 'cordis.patch.yml',
]
const offenders = SOURCE_FILES.filter((rel) => !ALLOWED_ABSOLUTE_PATH_FILES.includes(rel)
  && DRIVE_PATH.test(readFileSync(join(root, rel), 'utf8')))
check('an absolute path appears only in the files allowed to carry one',
  offenders.length === 0,
  offenders.length > 0 ? `new hard-coded path(s) in: ${offenders.join(', ')}` : 'allow-list intact')
{
  const dir = mkdtempSync(join(tmpdir(), 'dsh-mv-env-'))
  writeFileSync(join(dir, '.env'), 'MEMVAULT_DB_PATH=data/x.db\nMEMVAULT_EMBEDDER=openai\nOPENAI_EMBEDDING_MODEL=qwen3-embedding-8b\n')
  const { checkPaths } = await import('../lib/index.js')
  const options = { dbPath: join(dir, 'data', 'x.db'), statePath: join(dir, 'state.json') }
  const row = checkPaths({ ...options, projectDir: dir }).find((r) => r.key === 'serviceEmbedder')
  check('the service embedder is reported, with its model',
    Boolean(row) && row.detail.includes('openai') && row.detail.includes('qwen3-embedding-8b'),
    row ? row.detail : 'no serviceEmbedder row')
  const bare = checkPaths({ ...options, projectDir: join(dir, 'nope') }).find((r) => r.key === 'serviceEmbedder')
  check('an .env that sets nothing says which default applies',
    Boolean(bare) && bare.detail.includes('local'), bare ? bare.detail : 'missing')
}

check('every allow-listed file still contains one (a stale entry would be a lie)',
  ALLOWED_ABSOLUTE_PATH_FILES.every((rel) => DRIVE_PATH.test(readFileSync(join(root, rel), 'utf8'))),
  ALLOWED_ABSOLUTE_PATH_FILES.join(', '))

// ── display metadata (DSH reads locale JSON + ./icon without activating) ──────
// The plugin manager shows `meta.title` / `meta.description` / `meta.detail` and the
// exported icon on the Plugins page. None of it is code, so a typo or a missing file
// is invisible until someone opens the page — hence a check here.
{
  check('exports the icon and the locale resources DSH reads',
    pkg.exports?.['./icon'] === './icon.svg' && pkg.exports?.['./locale/*.json'] === './locale/*.json',
    JSON.stringify({ icon: pkg.exports?.['./icon'], locale: pkg.exports?.['./locale/*.json'] }))

  const icon = join(root, 'icon.svg')
  const iconSvg = existsSync(icon) ? readFileSync(icon, 'utf8') : ''
  check('the icon is a self-contained 36-unit SVG', /^<svg[\s>]/.test(iconSvg.trim())
    && /width="36"/.test(iconSvg) && /height="36"/.test(iconSvg) && /viewBox="0 0 36 36"/.test(iconSvg)
    && !/<script|<style|<image|<foreignObject/i.test(iconSvg),
    `${Buffer.byteLength(iconSvg, 'utf8')} bytes`)
  check('the icon stays inside the 256 KiB limit', Buffer.byteLength(iconSvg, 'utf8') <= 256 * 1024)

  for (const locale of ['en', 'zh']) {
    const file = join(root, 'locale', `${locale}.json`)
    let meta = null
    try { meta = JSON.parse(readFileSync(file, 'utf8'))?.meta ?? null } catch { meta = null }
    check(`locale/${locale}.json carries a title, a description and a detail document`,
      typeof meta?.title === 'string' && meta.title.trim() !== ''
      && typeof meta?.description === 'string' && meta.description.trim().length > 40
      && typeof meta?.detail === 'string' && meta.detail.endsWith('.md'),
      JSON.stringify(meta))
    // The page treats a declared-but-missing document as an error, not a fallback.
    const doc = typeof meta?.detail === 'string' ? join(root, meta.detail) : ''
    const docText = doc !== '' && existsSync(doc) ? readFileSync(doc, 'utf8') : null
    check(`locale/${locale}.json names a detail document that exists`, docText !== null, meta?.detail ?? '—')
    const imageLine = (docText ?? '').split('\n').map((line) => line.trim()).filter(Boolean)
    check(`the ${locale} detail document is exactly one image line`,
      imageLine.length === 1 && /^!\[[^\]]+\]\([^)]+\)$/.test(imageLine[0]), imageLine.join(' | '))
    const imagePath = imageLine[0]?.match(/\(([^)]+)\)$/)?.[1] ?? ''
    const image = imagePath === '' ? '' : join(doc, '..', imagePath)
    check(`the ${locale} detail image exists and is a self-contained SVG`,
      image !== '' && existsSync(image) && /^<svg[\s>]/.test(readFileSync(image, 'utf8').trim())
      && !/<script|<image|<foreignObject/i.test(readFileSync(image, 'utf8')),
      imagePath)
  }
}

console.log(`\n${failures.length === 0 ? 'ALL PASS' : `FAILED: ${failures.join(', ')}`}`)
process.exit(failures.length === 0 ? 0 : 1)

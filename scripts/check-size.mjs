import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Frontend size budgets. Keeps the desktop app light as block kinds, engines and
// packs accumulate. Raising one is a product decision, not a build fix: a pack or
// an engine that cannot fit must load on demand instead of growing the initial bundle.
//
// Numbers are kB (1,000 bytes) of minified output, not gzip.
export const budgets = {
  // Everything the entry HTML fetches before the first frame, including modulepreloads.
  initialJsKb: 1250,
  // Any one chunk fetched later, e.g. a pack's engine or the PDF reader.
  lazyChunkKb: 1500,
  cssKb: 250,
  // Every file the frontend build writes: JS, CSS, fonts, wasm, workers.
  outputKb: 8000,
}

const root = resolve(import.meta.dirname, '..')
const desktop = join(root, 'apps/desktop')
const vite = join(desktop, 'node_modules/vite/bin/vite.js')

// Every file the build wrote, with its size in bytes.
function files(dir) {
  return readdirSync(dir, { recursive: true })
    .map((name) => join(dir, name))
    .filter((path) => statSync(path).isFile())
    .map((path) => ({ name: relative(dir, path).split('\\').join('/'), size: statSync(path).size }))
}

// The entry HTML decides what the app pays for before it is usable: its own
// module scripts and every modulepreload link. Anything else is lazy.
function initial(html) {
  const eager = new Set()
  const add = (url) => eager.add(url.replace(/^\.?\//, '').split('?')[0])
  for (const [tag] of html.matchAll(/<script\b[^>]*>/gi)) {
    const src = /\bsrc="([^"]+)"/i.exec(tag)
    if (src) add(src[1])
  }
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    if (!/\brel="modulepreload"/i.test(tag)) continue
    const href = /\bhref="([^"]+)"/i.exec(tag)
    if (href) add(href[1])
  }
  return eager
}

const script = (file) => /\.m?js$/.test(file.name)

function measure(dir) {
  const all = files(dir)
  const html = readFileSync(join(dir, 'index.html'), 'utf8')
  const eager = initial(html)
  const entry = all.filter((file) => eager.has(file.name))
  const missing = [...eager].filter((name) => !all.some((file) => file.name === name))
  if (missing.length) throw new Error(`entry HTML names files the build did not write: ${missing.join(', ')}`)
  const initialJs = entry.filter(script).reduce((sum, file) => sum + file.size, 0)
  const lazy = all.filter((file) => script(file) && !eager.has(file.name))
  const largest = lazy.reduce((big, file) => (file.size > big.size ? file : big), { name: '', size: 0 })
  return {
    initial: { measured: initialJs, limit: budgets.initialJsKb },
    lazy: { measured: largest.size, limit: budgets.lazyChunkKb, name: largest.name },
    css: {
      measured: all.filter((file) => file.name.endsWith('.css')).reduce((sum, file) => sum + file.size, 0),
      limit: budgets.cssKb,
    },
    output: { measured: all.reduce((sum, file) => sum + file.size, 0), limit: budgets.outputKb },
  }
}

const kb = (bytes) => (bytes / 1000).toFixed(1) + ' kB'

// The developer visual check harness must be completely absent from production output.
export const devOnlyStrings = [
  'Note for Claude',
  'Reset example',
  'visual-check',
  'Prentis visual check',
  'VisualCheckBench',
  'seedExampleBank',
  'Fixed after your note',
  'Changed since you rated it',
  'Every check has a verdict',
  'left to test',
  'vc-dup-ci',
]

export function assertDevOnlyAbsent(dir) {
  const textFiles = files(dir).filter((file) => /\.(?:m?js|css|html|json|txt)$/.test(file.name))
  const leaks = []
  for (const file of textFiles) {
    const text = readFileSync(join(dir, file.name), 'utf8')
    for (const needle of devOnlyStrings) {
      if (text.includes(needle)) leaks.push(`"${needle}" in ${file.name}`)
    }
  }
  if (leaks.length) {
    throw new Error(`dev-only visual check leaked into the production build: ${leaks.join(', ')}`)
  }
}

function report(result) {
  const rows = [
    ['initial JS', result.initial.measured, result.initial.limit],
    [`lazy chunk (${result.lazy.name || 'none'})`, result.lazy.measured, result.lazy.limit],
    ['CSS total', result.css.measured, result.css.limit],
    ['frontend output', result.output.measured, result.output.limit],
  ]
  const over = rows.filter(([, measured, limit]) => measured > limit * 1000)
  const width = Math.max(...rows.map(([label]) => label.length)) + 2
  console.log('Frontend size budget')
  for (const [label, measured, limit] of rows) {
    const status = measured > limit * 1000 ? 'OVER' : 'ok'
    console.log(`${label.padEnd(width)}${kb(measured).padStart(11)}  ≤ ${kb(limit * 1000).padStart(11)}  ${status}`)
  }
  if (over.length) throw new Error(`size budget exceeded: ${over.map(([label]) => label).join(', ')}`)
}

export function main() {
  if (!existsSync(vite)) throw new Error(`vite not installed at ${relative(root, vite)}; run pnpm install`)

  // Build into a temporary directory so the repo keeps no build output and the
  // measurement is always of current sources, never a stale `dist`.
  const out = mkdtempSync(join(tmpdir(), 'prentis-size-'))
  try {
    const build = spawnSync(
      process.execPath,
      [vite, 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'warn'],
      {
        cwd: desktop,
        encoding: 'utf8',
        // A hung build must fail the check, not hang it.
        timeout: 180_000,
      },
    )
    if (build.status !== 0) {
      process.stderr.write(build.stdout ?? '')
      process.stderr.write(build.stderr ?? '')
      throw new Error('production build failed, so the size budget was not measured')
    }
    assertDevOnlyAbsent(out)
    report(measure(out))
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}

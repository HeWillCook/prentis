import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import ts from 'typescript'
import { cases } from '../tests/boundaries/cases.mjs'

const root = resolve('apps/desktop/src')
const config = ts.readConfigFile(resolve(root, '../tsconfig.json'), ts.sys.readFile)
const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, resolve(root, '..'))
const allowed = {
  contracts: [], learning: ['contracts'],
  workbench: ['contracts'], agent: ['contracts'], adapters: ['contracts'],
  'teaching-tools': ['contracts', 'workbench'],
  app: ['contracts', 'learning', 'workbench', 'teaching-tools', 'agent'],
  ui: ['app', 'contracts', 'workbench', 'teaching-tools'],
  'main.tsx': ['app', 'adapters', 'ui'],
}
const forbiddenGlobals = new Set('window document navigator localStorage sessionStorage fetch XMLHttpRequest WebSocket indexedDB globalThis process Buffer crypto Date performance setTimeout setInterval clearTimeout clearInterval setImmediate queueMicrotask requestAnimationFrame structuredClone Intl Temporal'.split(' '))

function readsOtherMember(parent, node) {
  if (ts.isPropertyAccessExpression(parent) && parent.expression === node) return parent.name.text !== 'random'
  return ts.isElementAccessExpression(parent) && parent.expression === node && !(ts.isStringLiteralLike(parent.argumentExpression) && parent.argumentExpression.text === 'random')
}

function violations(files, fixture = false) {
  const issues = new Set()
  const graph = new Map()
  const host = fixture ? {
    fileExists: path => Object.hasOwn(files, relative(root, path)),
    readFile: path => files[relative(root, path)],
  } : ts.sys
  for (const [file, text] of Object.entries(files)) {
    const owner = file.split('/')[0]
    const report = (rule, detail) => issues.add(fixture ? rule : `${file}: ${rule} ${detail}`)
    if (!Object.hasOwn(allowed, owner)) { report('unknown module', owner); continue }
    const portable = !['ui', 'main.tsx', 'adapters'].includes(owner)
    const edges = []
    graph.set(file, edges)
    function checkImport(node) {
      if (!node || !ts.isStringLiteralLike(node)) return report('dynamic', 'nonliteral import')
      const specifier = node.text
      const target = ts.resolveModuleName(specifier, resolve(root, file), options, host).resolvedModule
      if (!target || target.isExternalLibraryImport) {
        if (specifier.startsWith('@tauri-apps/') && file !== 'adapters/tauri.ts') report('tauri', specifier)
        else if (specifier.startsWith('.') && specifier.endsWith('.css') && !portable) return
        else if (portable && specifier !== 'zod' && !(file.endsWith('.test.ts') && specifier === 'vitest')) report('external', specifier)
        else if (owner === 'adapters' && /^react(?:-dom)?(\/|$)/.test(specifier)) report('external', specifier)
        return
      }
      const path = relative(root, target.resolvedFileName)
      const dependency = path.split('/')[0]
      edges.push(path)
      if (dependency === owner) return
      if (!allowed[owner].includes(dependency)) report('edge', path)
      else if (path !== `${dependency}/index.ts`) report('private', path)
    }
    function visit(node) {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        if (node.moduleSpecifier) checkImport(node.moduleSpecifier)
      } else if (ts.isImportTypeNode(node)) checkImport(node.argument.literal)
      else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) checkImport(node.arguments[0])
      else if (ts.isImportEqualsDeclaration(node) || (ts.isIdentifier(node) && node.text === 'require')) report('dynamic', 'use ES imports')
      if (portable && ts.isIdentifier(node)) {
        if (forbiddenGlobals.has(node.text) && (node.parent.name !== node || ts.isShorthandPropertyAssignment(node.parent))) report('global', node.text)
        if (node.text === 'Math' && !readsOtherMember(node.parent, node)) report('global', 'Math.random')
      }
      ts.forEachChild(node, visit)
    }
    if (owner !== 'ui' && file !== 'main.tsx' && file.endsWith('.tsx')) report('external', 'JSX')
    visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true))
  }
  const visited = new Set()
  function walk(file, stack) {
    if (stack.includes(file)) issues.add(fixture ? 'cycle' : `cycle: ${[...stack, file].join(' -> ')}`)
    if (visited.has(file)) return
    visited.add(file)
    for (const child of graph.get(file) ?? []) walk(child, [...stack, file])
  }
  for (const file of graph.keys()) walk(file, [])
  return [...issues]
}

for (const [name, files, expected] of cases) {
  const stubs = Object.fromEntries(Object.keys(allowed).map(key => [`${key}/index.ts`, '']))
  assert.deepEqual(violations({ ...stubs, 'learning/internal.ts': '', ...files }, true), expected, name)
}
const sources = readdirSync(root, { recursive: true }).filter(file => /\.tsx?$/.test(file))
const issues = violations(Object.fromEntries(sources.map(file => [file, readFileSync(resolve(root, file), 'utf8')])))
if (issues.length) throw new Error(issues.join('\n'))
console.log(`Boundaries: ${cases.length} controls, ${sources.length} source files passed`)

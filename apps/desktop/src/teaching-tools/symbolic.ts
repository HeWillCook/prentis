// Deterministic, zero-dependency symbolic math parser and equivalence checker.
// Pure portable TypeScript: no eval, no randomness, strictly bounded input/depth.

export type SymbolicSlipKind = 'exact' | 'trap' | 'sign' | 'constant_c' | 'factor' | 'form' | 'mismatch'

export type SymbolicResult = {
  matches: boolean
  kind: SymbolicSlipKind
  message: string
}

export type SymbolicTrap = {
  expr: string
  cue: string
}

export type SymbolicOptions = {
  tolerance?: number
  form?: 'factored' | 'expanded'
  traps?: SymbolicTrap[]
  hint?: string
}

export type PropertySpec =
  | { kind: 'orthogonal'; vector: number[]; hint?: string }
  | { kind: 'ode2'; a: number; b: number; c: number; rhs?: string; variable?: 't' | 'x'; nontrivial?: boolean; hint?: string }
  | { kind: 'derivativeAt'; variable: 'x' | 't'; at: number; value: number; tolerance?: number; hint?: string }

export type Ast =
  | { kind: 'num'; value: number }
  | { kind: 'var'; name: string }
  | { kind: 'unary'; op: '-' | '+'; arg: Ast }
  | { kind: 'binary'; op: '+' | '-' | '*' | '/' | '^'; left: Ast; right: Ast }
  | { kind: 'call'; fn: FnName; arg: Ast }

type FnName =
  | 'sin'
  | 'cos'
  | 'tan'
  | 'sec'
  | 'csc'
  | 'cot'
  | 'asin'
  | 'acos'
  | 'atan'
  | 'sinh'
  | 'cosh'
  | 'tanh'
  | 'sqrt'
  | 'abs'
  | 'exp'
  | 'ln'
  | 'log'

// The longest expression parseMath reads. Callers that ask it about a longer string must
// not read the refusal as "this is malformed".
export const maxMathInput = 400
const MAX_TOKENS = 160
const MAX_DEPTH = 24

const FUNCTIONS = new Set<string>([
  'sin',
  'cos',
  'tan',
  'sec',
  'csc',
  'cot',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
  'sqrt',
  'abs',
  'exp',
  'ln',
  'log',
])

const FUNCTION_ALIASES: Record<string, FnName> = {
  arcsin: 'asin',
  arccos: 'acos',
  arctan: 'atan',
  sen: 'sin',
}

const GREEK_WORDS = new Set([
  'pi',
  'theta',
  'lambda',
  'omega',
  'alpha',
  'beta',
  'gamma',
  'delta',
  'mu',
  'phi',
  'psi',
  'tau',
  'sigma',
  'rho',
])

// Wide deterministic irrational-like sample coordinates covering negative, fractional, and >4 domains.
const SAMPLES = [
  -7.31847, -4.83129, -2.07159, -1.29413, -0.37129,
  0.37129, 0.81943, 1.47291, 2.89103, 5.17291, 8.43107, 1.11937,
]

type Token =
  | { kind: 'num'; value: number }
  | { kind: 'id'; value: string }
  | { kind: 'fn'; value: FnName }
  | { kind: 'op'; value: '+' | '-' | '*' | '/' | '^'; implicit?: boolean }
  | { kind: 'lparen' }
  | { kind: 'rparen' }

function readBraceGroup(src: string, openIdx: number): { content: string; end: number } | undefined {
  if (src[openIdx] !== '{') return undefined
  let depth = 0
  for (let i = openIdx; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}') {
      depth--
      if (depth === 0) return { content: src.slice(openIdx + 1, i), end: i + 1 }
    }
  }
  return undefined
}

function readBracketGroup(src: string, openIdx: number): { content: string; end: number } | undefined {
  if (src[openIdx] !== '[') return undefined
  let depth = 0
  for (let i = openIdx; i < src.length; i++) {
    if (src[i] === '[') depth++
    else if (src[i] === ']') {
      depth--
      if (depth === 0) return { content: src.slice(openIdx + 1, i), end: i + 1 }
    }
  }
  return undefined
}

function expandLatex(input: string, depth = 0): string | undefined {
  if (depth > 8 || input.length > maxMathInput * 2) return undefined
  let s = input
    .trim()
    .replace(/^\$\$|\$\$$/g, '')
    .replace(/^\$|\$$/g, '')
    .replace(/^\\\(|\\\)$/g, '')
    .replace(/^\\\[|\\\]$/g, '')
    .replace(/[−–—]/g, '-')
    .replace(/[·×]/g, '*')
    .replace(/π/g, ' pi ')
    .replace(/θ/g, ' theta ')
    .replace(/λ/g, ' lambda ')
    .replace(/ω/g, ' omega ')
    .replace(/α/g, ' alpha ')
    .replace(/β/g, ' beta ')
    .replace(/μ/g, ' mu ')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/√\s*\(/g, 'sqrt(')
    .replace(/√\s*(\d+(?:\.\d+)?|[a-zA-Z])/g, 'sqrt($1)')
    .replace(/\\left|\\right|\\,|\\;|\\!|\\quad|\\qquad|\\ /g, ' ')
    .replace(/\\cdot|\\times/g, '*')
    .replace(/\\lvert/g, '|')
    .replace(/\\rvert/g, '|')
    // Compact unspaced exponential powers like e^2x, 2e^-2t, te^-2t, e^-2t(1+2t), e^-2tcos(3t)
    // bind coefficient+variable tightly, without touching polynomial products like t^2e^(-2t), x^2e^x, or 3x^2y.
    .replace(
      /e\^([+-]?\d+(?:\.\d+)?[a-zA-Z])(?=(?:sin|cos|tan|sec|csc|cot|ln|log|exp|sqrt|abs)\b|[^a-zA-Z0-9_^]|$)/g,
      'e^($1)',
    )

  let out = ''
  let i = 0
  while (i < s.length) {
    if (s[i] === '\\') {
      const rest = s.slice(i)
      const frac = /^\\[dt]?frac\s*/.exec(rest)
      if (frac) {
        const g1 = readBraceGroup(s, i + frac[0].length)
        if (!g1) return undefined
        let nextIdx = g1.end
        while (s[nextIdx] === ' ') nextIdx++
        const g2 = readBraceGroup(s, nextIdx)
        if (!g2) return undefined
        const num = expandLatex(g1.content, depth + 1)
        const den = expandLatex(g2.content, depth + 1)
        if (num === undefined || den === undefined) return undefined
        out += `((${num})/(${den}))`
        i = g2.end
        continue
      }
      const sq = /^\\sqrt\s*/.exec(rest)
      if (sq) {
        let idx = i + sq[0].length
        let root: string | undefined
        if (s[idx] === '[') {
          const br = readBracketGroup(s, idx)
          if (!br) return undefined
          root = expandLatex(br.content, depth + 1)
          if (root === undefined) return undefined
          idx = br.end
          while (s[idx] === ' ') idx++
        }
        const g = readBraceGroup(s, idx)
        if (!g) return undefined
        const inner = expandLatex(g.content, depth + 1)
        if (inner === undefined) return undefined
        out += root !== undefined ? `((${inner})^(1/(${root})))` : `sqrt(${inner})`
        i = g.end
        continue
      }
      const cmd = /^\\([a-zA-Z]+)/.exec(rest)
      if (cmd) {
        const name = cmd[1]!
        if (name === 'text' || name === 'mathrm' || name === 'operatorname') {
          const g = readBraceGroup(s, i + cmd[0].length)
          if (!g) return undefined
          out += ' ' + g.content + ' '
          i = g.end
          continue
        }
        out += ' ' + name + ' '
        i += cmd[0].length
        continue
      }
    }
    if (s[i] === '^' && s[i + 1] === '{') {
      const g = readBraceGroup(s, i + 1)
      if (!g) return undefined
      const inner = expandLatex(g.content, depth + 1)
      if (inner === undefined) return undefined
      out += `^(${inner})`
      i = g.end
      continue
    }
    if (s[i] === '_' && s[i + 1] === '{') {
      const g = readBraceGroup(s, i + 1)
      if (!g) return undefined
      const clean = g.content.replace(/\s+/g, '')
      if (!/^[a-zA-Z0-9]+$/.test(clean)) return undefined
      out += `_${clean}`
      i = g.end
      continue
    }
    out += s[i]
    i++
  }

  // Convert non-nested |expr| to abs(expr)
  let absConverted = ''
  let inAbs = false
  for (let k = 0; k < out.length; k++) {
    if (out[k] === '|') {
      absConverted += inAbs ? ')' : 'abs('
      inAbs = !inAbs
    } else {
      absConverted += out[k]
    }
  }
  if (inAbs) return undefined
  return absConverted.trim()
}

const KNOWN_WORDS = [...Object.keys(FUNCTION_ALIASES), ...FUNCTIONS, ...GREEK_WORDS]

function containsKnownMathWord(lower: string): boolean {
  return KNOWN_WORDS.some((w) => w.length >= 2 && lower.includes(w))
}

function classifyIdent(raw: string): Token[] | undefined {
  const lower = raw.toLowerCase()
  if (FUNCTIONS.has(lower)) return [{ kind: 'fn', value: lower as FnName }]
  if (lower in FUNCTION_ALIASES) return [{ kind: 'fn', value: FUNCTION_ALIASES[lower]! }]
  if (GREEK_WORDS.has(lower)) return [{ kind: 'id', value: lower }]
  if (/^[a-zA-Z](?:_?\d+)?$/.test(raw)) {
    return [{ kind: 'id', value: raw.replace('_', '') }]
  }
  // Reject obvious English prose words (>= 4 pure letters that don't embed a math function/Greek name like xsin or tcos).
  if (/^[a-z]{4,}$/i.test(raw) && !containsKnownMathWord(lower)) return undefined

  const tokens: Token[] = []
  let rest = raw
  let guard = 0
  while (rest.length > 0 && guard++ < 16) {
    const rl = rest.toLowerCase()
    let matched: string | undefined
    for (const word of KNOWN_WORDS) {
      if (rl.startsWith(word)) {
        if (!matched || word.length > matched.length) matched = word
      }
    }
    if (matched) {
      if (FUNCTIONS.has(matched)) tokens.push({ kind: 'fn', value: matched as FnName })
      else if (matched in FUNCTION_ALIASES) tokens.push({ kind: 'fn', value: FUNCTION_ALIASES[matched]! })
      else tokens.push({ kind: 'id', value: matched })
      rest = rest.slice(matched.length)
      continue
    }
    const sub = /^([a-zA-Z]_?\d+)/.exec(rest)
    if (sub) {
      tokens.push({ kind: 'id', value: sub[1]!.replace('_', '') })
      rest = rest.slice(sub[1]!.length)
      continue
    }
    tokens.push({ kind: 'id', value: rest[0]! })
    rest = rest.slice(1)
  }
  return tokens.length ? tokens : undefined
}

function tokenize(src: string): Token[] | undefined {
  if (!src || src.length > maxMathInput * 2) return undefined
  const raw: Token[] = []
  let i = 0
  while (i < src.length) {
    const ch = src[i]!
    if (/\s/.test(ch)) {
      i++
      continue
    }
    if (ch === '(' || ch === '[' || ch === '{') {
      raw.push({ kind: 'lparen' })
      i++
      continue
    }
    if (ch === ')' || ch === ']' || ch === '}') {
      raw.push({ kind: 'rparen' })
      i++
      continue
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      raw.push({ kind: 'op', value: ch })
      i++
      continue
    }
    if (/[0-9.]/.test(ch)) {
      const m = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i))
      if (!m) return undefined
      const value = Number(m[0])
      if (!Number.isFinite(value)) return undefined
      raw.push({ kind: 'num', value })
      i += m[0].length
      continue
    }
    if (/[a-zA-Z]/.test(ch)) {
      const m = /^[a-zA-Z]+(?:_?\d+)?/.exec(src.slice(i))
      if (!m) return undefined
      const pieces = classifyIdent(m[0])
      if (!pieces) return undefined
      raw.push(...pieces)
      i += m[0].length
      continue
    }
    return undefined
  }
  if (!raw.length || raw.length > MAX_TOKENS) return undefined

  // Insert implicit multiplication tokens where mathematically unambiguous.
  const out: Token[] = []
  const endsFnPower = () => {
    const last = out.length - 1
    if (last < 2) return false
    if (out[last - 1]?.kind === 'op' && (out[last - 1] as { value: string }).value === '^' && out[last - 2]?.kind === 'fn') {
      return true
    }
    if (out[last]?.kind === 'rparen') {
      let depth = 0
      for (let j = last; j >= 0; j--) {
        if (out[j]?.kind === 'rparen') depth++
        else if (out[j]?.kind === 'lparen') {
          depth--
          if (depth === 0) {
            return (
              j >= 2 &&
              out[j - 1]?.kind === 'op' &&
              (out[j - 1] as { value: string }).value === '^' &&
              out[j - 2]?.kind === 'fn'
            )
          }
        }
      }
    }
    return false
  }
  for (let k = 0; k < raw.length; k++) {
    const curr = raw[k]!
    const prev = out[out.length - 1]
    const isFnPowerArg = (curr.kind === 'lparen' || curr.kind === 'id') && endsFnPower()
    if (prev && !isFnPowerArg) {
      const prevEndsAtom = prev.kind === 'num' || prev.kind === 'id' || prev.kind === 'rparen'
      const currStartsAtom = curr.kind === 'num' || curr.kind === 'id' || curr.kind === 'fn' || curr.kind === 'lparen'
      if (prevEndsAtom && currStartsAtom) {
        out.push({ kind: 'op', value: '*', implicit: true })
      }
    }
    out.push(curr)
    if (out.length > MAX_TOKENS) return undefined
  }
  return out
}

export function parseMath(input: string): Ast | undefined {
  if (!input || input.length > maxMathInput) return undefined
  const expanded = expandLatex(input)
  if (!expanded) return undefined
  const tokens = tokenize(expanded)
  if (!tokens) return undefined

  const toks = tokens
  let pos = 0
  const peek = () => toks[pos]
  const consume = () => toks[pos++]

  function parseExpr(depth: number): Ast | undefined {
    if (depth > MAX_DEPTH) return undefined
    let left = parseTerm(depth + 1)
    if (!left) return undefined
    while (true) {
      const t = peek()
      if (t?.kind === 'op' && (t.value === '+' || t.value === '-')) {
        consume()
        const right = parseTerm(depth + 1)
        if (!right) return undefined
        left = { kind: 'binary', op: t.value, left, right }
      } else {
        break
      }
    }
    return left
  }

  function parseTerm(depth: number): Ast | undefined {
    if (depth > MAX_DEPTH) return undefined
    let left = parseUnary(depth + 1)
    if (!left) return undefined
    while (true) {
      const t = peek()
      if (t?.kind === 'op' && (t.value === '*' || t.value === '/')) {
        consume()
        const right = parseUnary(depth + 1)
        if (!right) return undefined
        left = { kind: 'binary', op: t.value, left, right }
      } else {
        break
      }
    }
    return left
  }

  function parseUnary(depth: number): Ast | undefined {
    if (depth > MAX_DEPTH) return undefined
    const t = peek()
    if (t?.kind === 'op' && (t.value === '-' || t.value === '+')) {
      consume()
      const arg = parseUnary(depth + 1)
      if (!arg) return undefined
      return t.value === '-' ? { kind: 'unary', op: '-', arg } : arg
    }
    return parsePower(depth + 1)
  }

  function parsePower(depth: number): Ast | undefined {
    if (depth > MAX_DEPTH) return undefined
    const base = parsePrimary(depth + 1)
    if (!base) return undefined
    const t = peek()
    if (t?.kind === 'op' && t.value === '^') {
      consume()
      const right = parseUnary(depth + 1)
      if (!right) return undefined
      return { kind: 'binary', op: '^', left: base, right }
    }
    return base
  }

  // Tightly-bound argument for unparenthesized function calls like "sin 2x" or "cos -3t".
  function parseFnBareArg(depth: number): Ast | undefined {
    if (depth > MAX_DEPTH) return undefined
    let left = parseUnary(depth + 1)
    if (!left) return undefined
    while (true) {
      const t = peek()
      if (t?.kind === 'op' && t.value === '*' && t.implicit) {
        const next = toks[pos + 1]
        if (next && next.kind === 'fn') break
        consume()
        const right = parsePower(depth + 1)
        if (!right) return undefined
        left = { kind: 'binary', op: '*', left, right }
      } else {
        break
      }
    }
    return left
  }

  function parsePrimary(depth: number): Ast | undefined {
    if (depth > MAX_DEPTH) return undefined
    const t = peek()
    if (!t) return undefined
    if (t.kind === 'num') {
      consume()
      return { kind: 'num', value: t.value }
    }
    if (t.kind === 'id') {
      consume()
      if (t.value === 'pi') return { kind: 'num', value: Math.PI }
      if (t.value === 'e') return { kind: 'num', value: Math.E }
      return { kind: 'var', name: t.value }
    }
    if (t.kind === 'fn') {
      consume()
      let power: Ast | undefined
      if (peek()?.kind === 'op' && (peek() as { value: string }).value === '^') {
        consume()
        power = parseUnary(depth + 1)
        if (!power) return undefined
      }
      let arg: Ast | undefined
      if (peek()?.kind === 'lparen') {
        consume()
        arg = parseExpr(depth + 1)
        if (!arg || peek()?.kind !== 'rparen') return undefined
        consume()
      } else {
        arg = parseFnBareArg(depth + 1)
      }
      if (!arg) return undefined
      const call: Ast = { kind: 'call', fn: t.value, arg }
      return power ? { kind: 'binary', op: '^', left: call, right: power } : call
    }
    if (t.kind === 'lparen') {
      consume()
      const inner = parseExpr(depth + 1)
      if (!inner || peek()?.kind !== 'rparen') return undefined
      consume()
      return inner
    }
    return undefined
  }

  const ast = parseExpr(0)
  if (!ast || pos !== tokens.length) return undefined
  return ast
}

export function collectVars(node: Ast, out = new Set<string>()): Set<string> {
  if (node.kind === 'var') out.add(node.name)
  else if (node.kind === 'unary' || node.kind === 'call') collectVars(node.arg, out)
  else if (node.kind === 'binary') {
    collectVars(node.left, out)
    collectVars(node.right, out)
  }
  return out
}

export function hasBinaryAddSub(node: Ast): boolean {
  if (node.kind === 'unary' || node.kind === 'call') return hasBinaryAddSub(node.arg)
  if (node.kind === 'binary') {
    if (node.op === '+' || node.op === '-') return true
    return hasBinaryAddSub(node.left) || hasBinaryAddSub(node.right)
  }
  return false
}

function renameVars(node: Ast, map: Map<string, string>): Ast {
  if (node.kind === 'var') return { kind: 'var', name: map.get(node.name) ?? node.name }
  if (node.kind === 'unary') return { ...node, arg: renameVars(node.arg, map) }
  if (node.kind === 'call') return { ...node, arg: renameVars(node.arg, map) }
  if (node.kind === 'binary') {
    return { ...node, left: renameVars(node.left, map), right: renameVars(node.right, map) }
  }
  return node
}

/** Evaluate a parsed expression at the given variable values; undefined when it is not a finite real number. */
export function evaluateAst(node: Ast, env: Record<string, number>): number | undefined {
  return evalAst(node, env)
}

function evalAst(node: Ast, env: Record<string, number>): number | undefined {
  let value: number
  if (node.kind === 'num') return node.value
  if (node.kind === 'var') {
    const v = env[node.name]
    return v !== undefined && Number.isFinite(v) ? v : undefined
  }
  if (node.kind === 'unary') {
    const v = evalAst(node.arg, env)
    if (v === undefined) return undefined
    value = node.op === '-' ? -v : v
  } else if (node.kind === 'binary') {
    const l = evalAst(node.left, env)
    const r = evalAst(node.right, env)
    if (l === undefined || r === undefined) return undefined
    switch (node.op) {
      case '+':
        value = l + r
        break
      case '-':
        value = l - r
        break
      case '*':
        value = l * r
        break
      case '/':
        if (Math.abs(r) < 1e-12) return undefined
        value = l / r
        break
      case '^':
        if (l < 0 && !Number.isInteger(r)) return undefined
        if (l === 0 && r <= 0) return undefined
        value = l ** r
        break
    }
  } else {
    const v = evalAst(node.arg, env)
    if (v === undefined) return undefined
    switch (node.fn) {
      case 'sin':
        value = Math.sin(v)
        break
      case 'cos':
        value = Math.cos(v)
        break
      case 'tan':
        value = Math.tan(v)
        break
      case 'sec':
        value = 1 / Math.cos(v)
        break
      case 'csc':
        value = 1 / Math.sin(v)
        break
      case 'cot':
        value = 1 / Math.tan(v)
        break
      case 'asin':
        value = Math.asin(v)
        break
      case 'acos':
        value = Math.acos(v)
        break
      case 'atan':
        value = Math.atan(v)
        break
      case 'sinh':
        value = Math.sinh(v)
        break
      case 'cosh':
        value = Math.cosh(v)
        break
      case 'tanh':
        value = Math.tanh(v)
        break
      case 'sqrt':
        if (v < 0) return undefined
        value = Math.sqrt(v)
        break
      case 'abs':
        value = Math.abs(v)
        break
      case 'exp':
        value = Math.exp(v)
        break
      case 'ln':
        if (v <= 0) return undefined
        value = Math.log(v)
        break
      case 'log':
        if (v <= 0) return undefined
        value = Math.log10(v)
        break
    }
  }
  return Number.isFinite(value) ? value : undefined
}

function alignVariableCase(actual: Ast, expected: Ast): Ast {
  const expVars = collectVars(expected)
  const actVars = collectVars(actual)
  const map = new Map<string, string>()
  for (const v of actVars) {
    if (expVars.has(v)) continue
    const matches = [...expVars].filter((e) => e.toLowerCase() === v.toLowerCase())
    if (matches.length === 1 && !actVars.has(matches[0]!)) {
      map.set(v, matches[0]!)
    }
  }
  return map.size ? renameVars(actual, map) : actual
}

function sampleEnvs(vars: string[]): Record<string, number>[] {
  if (!vars.length) return [{}]
  return SAMPLES.map((_, idx) => {
    const env: Record<string, number> = {}
    vars.forEach((v, vi) => {
      const s = SAMPLES[(idx + vi * 5) % SAMPLES.length]!
      env[v] = s + vi * 0.137
    })
    return env
  })
}

function evalPairs(a: Ast, b: Ast, checkDomain = true): { a: number; b: number }[] | undefined {
  const vars = [...new Set([...collectVars(a), ...collectVars(b)])]
  const envs = sampleEnvs(vars)
  const pairs: { a: number; b: number }[] = []
  let domainMismatches = 0
  for (const env of envs) {
    const va = evalAst(a, env)
    const vb = evalAst(b, env)
    if (va !== undefined && vb !== undefined) {
      pairs.push({ a: va, b: vb })
    } else if (checkDomain && (va === undefined) !== (vb === undefined)) {
      domainMismatches++
    }
  }
  // Reject domain mismatches like ln(x) vs ln|x| where one side is undefined across negative reals.
  if (checkDomain && domainMismatches >= 2) return undefined
  const required = vars.length === 0 ? 1 : 5
  return pairs.length >= required ? pairs : undefined
}

function close(a: number, b: number, explicitTol?: number): boolean {
  if (explicitTol !== undefined) return Math.abs(a - b) <= explicitTol
  if (b === 0) return Math.abs(a) <= 1e-9
  const scale = Math.max(Math.abs(a), Math.abs(b))
  return Math.abs(a - b) <= 1e-8 * scale
}

function directEquivalent(actual: Ast, expected: Ast, explicitTol?: number): boolean {
  const pairs = evalPairs(actual, expected, true)
  if (!pairs) return false
  return pairs.every((p) => close(p.a, p.b, explicitTol))
}

function substituteVar(node: Ast, name: string, value: number): Ast {
  if (node.kind === 'var' && node.name === name) return { kind: 'num', value }
  if (node.kind === 'unary') return { ...node, arg: substituteVar(node.arg, name, value) }
  if (node.kind === 'call') return { ...node, arg: substituteVar(node.arg, name, value) }
  if (node.kind === 'binary') {
    return {
      ...node,
      left: substituteVar(node.left, name, value),
      right: substituteVar(node.right, name, value),
    }
  }
  return node
}

// Detect a free additive constant like + C or + K (i.e. f(..., v=2) - f(..., v=0) == 2*k for nonzero constant k).
function findAdditiveConstant(ast: Ast): string | undefined {
  const candidates = [...collectVars(ast)].filter((v) => /^[cCkK]\d*$/.test(v))
  for (const v of candidates) {
    const f0 = substituteVar(ast, v, 0)
    const f1 = substituteVar(ast, v, 1)
    const f2 = substituteVar(ast, v, 2)
    const d1: Ast = { kind: 'binary', op: '-', left: f1, right: f0 }
    const d2: Ast = { kind: 'binary', op: '-', left: f2, right: f1 }
    const p1 = evalPairs(d1, d2, false)
    if (!p1 || !p1.length) continue
    const slope = p1[0]!.a
    if (Math.abs(slope) > 1e-6 && p1.every((p) => close(p.a, slope, 1e-5) && close(p.b, slope, 1e-5))) {
      return v
    }
  }
  return undefined
}

function isConstantDifference(a: Ast, b: Ast, explicitTol?: number): boolean {
  const diff: Ast = { kind: 'binary', op: '-', left: a, right: b }
  const pairs = evalPairs(diff, { kind: 'num', value: 0 }, true)
  if (!pairs || !pairs.length) return false
  const first = pairs[0]!.a
  const tol = explicitTol ?? Math.max(1e-5, 1e-5 * Math.abs(first))
  return pairs.every((p) => Math.abs(p.a - first) <= tol)
}

function isLinearInConstants(ast: Ast, c1: string, c2: string): boolean {
  const f10 = substituteVar(substituteVar(ast, c1, 1), c2, 0)
  const f01 = substituteVar(substituteVar(ast, c1, 0), c2, 1)
  const f11 = substituteVar(substituteVar(ast, c1, 1), c2, 1)
  const f20 = substituteVar(substituteVar(ast, c1, 2), c2, 0)
  const f02 = substituteVar(substituteVar(ast, c1, 0), c2, 2)
  const sum: Ast = { kind: 'binary', op: '+', left: f10, right: f01 }
  const dbl1: Ast = { kind: 'binary', op: '*', left: { kind: 'num', value: 2 }, right: f10 }
  const dbl2: Ast = { kind: 'binary', op: '*', left: { kind: 'num', value: 2 }, right: f01 }
  return (
    directEquivalent(sum, f11, 1e-5) &&
    directEquivalent(dbl1, f20, 1e-5) &&
    directEquivalent(dbl2, f02, 1e-5)
  )
}

export function astEquivalent(actual: Ast, expected: Ast, explicitTol?: number): boolean {
  const aligned = alignVariableCase(actual, expected)
  if (directEquivalent(aligned, expected, explicitTol)) return true

  // Allow swapped indexed ODE integration constants (C1/C2, c_1/c_2, k1/k2) ONLY when the expression
  // has an independent variable (like t or x) and is linear in that pair of dummy constants.
  const expVars = [...collectVars(expected)]
  const actVars = [...collectVars(aligned)]
  const constPair = expVars.filter((v) => /^[cCkK]_?[12]$/.test(v))
  const indepVars = expVars.filter((v) => !constPair.includes(v))
  if (
    constPair.length === 2 &&
    indepVars.length >= 1 &&
    constPair.every((v) => actVars.includes(v)) &&
    isLinearInConstants(expected, constPair[0]!, constPair[1]!)
  ) {
    const swapped = renameVars(
      aligned,
      new Map([
        [constPair[0]!, constPair[1]!],
        [constPair[1]!, constPair[0]!],
      ]),
    )
    if (directEquivalent(swapped, expected, explicitTol)) return true
  }

  // Indefinite-integral equivalence up to a constant when BOTH sides include a free additive constant (+C, +K, etc.).
  const expConst = findAdditiveConstant(expected)
  const actConst = findAdditiveConstant(aligned)
  if (expConst && actConst) {
    const baseExp = substituteVar(expected, expConst, 0)
    const baseAct = substituteVar(aligned, actConst, 0)
    if (isConstantDifference(baseAct, baseExp, explicitTol)) return true
  }

  return false
}

function isConstantRatio(actual: Ast, expected: Ast, explicitTol?: number): number | undefined {
  const aligned = alignVariableCase(actual, expected)
  const pairs = evalPairs(aligned, expected, true)
  if (!pairs) return undefined
  const nonZero = pairs.filter((p) => Math.abs(p.b) > 1e-5)
  if (nonZero.length < Math.min(4, pairs.length)) return undefined
  const first = nonZero[0]!.a / nonZero[0]!.b
  if (!Number.isFinite(first) || Math.abs(first) < 1e-6) return undefined
  return nonZero.every((p) => close(p.a, first * p.b, explicitTol ?? 1e-5 * Math.max(1, Math.abs(p.a)))) ? first : undefined
}

function isFactoredAst(node: Ast): boolean {
  let cur = node
  while (cur.kind === 'unary') cur = cur.arg
  return cur.kind === 'binary' && (cur.op === '*' || cur.op === '^' || cur.op === '/')
}

function hasSumInsideProduct(node: Ast): boolean {
  if (node.kind === 'unary' || node.kind === 'call') return hasSumInsideProduct(node.arg)
  if (node.kind === 'binary') {
    if (node.op === '*') {
      const sumSide = (n: Ast) => n.kind === 'binary' && (n.op === '+' || n.op === '-')
      if (sumSide(node.left) || sumSide(node.right)) return true
    }
    if (node.op === '^') {
      const base = node.left
      if (base.kind === 'binary' && (base.op === '+' || base.op === '-') && node.right.kind === 'num' && node.right.value >= 2) {
        return true
      }
    }
    return hasSumInsideProduct(node.left) || hasSumInsideProduct(node.right)
  }
  return false
}

export function splitTopLevel(input: string, sep: string): string[] {
  const parts: string[] = []
  let depth = 0
  let cur = ''
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!
    if (ch === '(' || ch === '[' || ch === '{' || ch === '<') depth++
    else if (ch === ')' || ch === ']' || ch === '}' || ch === '>') depth = Math.max(0, depth - 1)
    if (ch === sep && depth === 0) {
      parts.push(cur.trim())
      cur = ''
    } else {
      cur += ch
    }
  }
  parts.push(cur.trim())
  return parts
}

function parseTuple(input: string): Ast[] | undefined {
  const s = input.trim()
  const wrapped =
    (s.startsWith('(') && s.endsWith(')')) ||
    (s.startsWith('[') && s.endsWith(']')) ||
    (s.startsWith('<') && s.endsWith('>'))
  if (!wrapped) return undefined
  const inner = s.slice(1, -1).trim()
  const items = splitTopLevel(inner, ',')
  if (items.length < 2) return undefined
  const parsed = items.map(parseMath)
  return parsed.every((p): p is Ast => !!p) ? parsed : undefined
}

function parseSet(input: string): Ast[] | undefined {
  let s = input.trim().replace(/^\{|\}$/g, '').trim()
  const rawItems = splitTopLevel(s, ',')
  if (rawItems.length < 2) return undefined
  // Support both "x = 2, 3" and "x = 2, x = 3" root lists.
  const firstEq = /^([a-zA-Z])\s*=\s*(.+)$/.exec(rawItems[0]!)
  const sharedVar = firstEq?.[1]
  const items = rawItems.map((item, idx) => {
    const m = /^([a-zA-Z])\s*=\s*(.+)$/.exec(item)
    if (m) {
      if (idx === 0 || (sharedVar && m[1] === sharedVar)) return m[2]!.trim()
    }
    return item
  })
  const parsed = items.map(parseMath)
  return parsed.every((p): p is Ast => !!p) ? parsed : undefined
}

function normalizeEquationLhs(side: string): string {
  // Normalize "y(t)" or "f(x)" on the LHS of an equation to "y" / "f" so it matches "y = ...".
  const fnLhs = /^\s*([a-zA-Z](?:_?\d+)?)\s*\(\s*[a-zA-Z]\s*\)\s*$/.exec(side)
  return fnLhs ? fnLhs[1]! : side
}

function parseEquation(input: string): { lhs: Ast; rhs: Ast; diff: Ast; rhsRaw: string } | undefined {
  const sides = splitTopLevel(input, '=')
  if (sides.length !== 2) return undefined
  const lhs = parseMath(normalizeEquationLhs(sides[0]!))
  const rhs = parseMath(sides[1]!)
  if (!lhs || !rhs) return undefined
  return { lhs, rhs, diff: { kind: 'binary', op: '-', left: lhs, right: rhs }, rhsRaw: sides[1]! }
}

function matchTraps(actualTrim: string, traps: SymbolicTrap[] | undefined, explicitTol?: number): SymbolicResult | undefined {
  for (const trap of traps ?? []) {
    const res = checkSymbolic(actualTrim, trap.expr, { tolerance: explicitTol })
    if (res?.matches) return { matches: false, kind: 'trap', message: trap.cue }
  }
  return undefined
}

export function checkSymbolic(
  actualInput: string,
  expectedInput: string,
  options: SymbolicOptions = {},
): SymbolicResult | undefined {
  const explicitTol = options.tolerance
  const actualTrim = actualInput.trim()
  const expectedTrim = expectedInput.trim()
  if (!actualTrim || !expectedTrim) return undefined

  // 1. Tuple / vector check
  const expTuple = parseTuple(expectedTrim)
  if (expTuple) {
    const actTuple = parseTuple(actualTrim)
    if (!actTuple) return undefined
    if (actTuple.length === expTuple.length && actTuple.every((a, i) => astEquivalent(a, expTuple[i]!, explicitTol))) {
      return { matches: true, kind: 'exact', message: 'Matches the key.' }
    }
    const trapHit = matchTraps(actualTrim, options.traps, explicitTol)
    if (trapHit) return trapHit
    return {
      matches: false,
      kind: 'mismatch',
      message: 'Try again. ' + (options.hint ?? 'Check each component and its sign.'),
    }
  }

  // 2. Unordered set / multiple roots check
  const expSet = parseSet(expectedTrim)
  if (expSet) {
    const actSet = parseSet(actualTrim)
    if (!actSet) return undefined
    if (actSet.length === expSet.length) {
      const used = new Set<number>()
      const allMatched = expSet.every((e) => {
        const idx = actSet.findIndex((a, i) => !used.has(i) && astEquivalent(a, e, explicitTol))
        if (idx < 0) return false
        used.add(idx)
        return true
      })
      if (allMatched) return { matches: true, kind: 'exact', message: 'Matches the key.' }
    }
    const trapHit = matchTraps(actualTrim, options.traps, explicitTol)
    if (trapHit) return trapHit
    return {
      matches: false,
      kind: 'mismatch',
      message: 'Try again. ' + (options.hint ?? 'Check that every root/value matches.'),
    }
  }

  // 3. Equation check (e.g. "y(t) = 2t + 1" vs "y = 2t + 1" vs "2t - y = -1" or bare RHS "2t + 1")
  const expEq = parseEquation(expectedTrim)
  if (expEq) {
    const actEq = parseEquation(actualTrim)
    if (actEq) {
      const ratio = isConstantRatio(actEq.diff, expEq.diff, explicitTol)
      if (ratio !== undefined) return { matches: true, kind: 'exact', message: 'Matches the key.' }
      const trapHit = matchTraps(actualTrim, options.traps, explicitTol)
      if (trapHit) return trapHit
      return {
        matches: false,
        kind: 'mismatch',
        message: 'Try again. ' + (options.hint ?? 'Check both sides of the equation.'),
      }
    }
    if (expEq.lhs.kind === 'var') {
      return checkSymbolic(actualTrim, expEq.rhsRaw, options)
    }
    return undefined
  }

  // 4. Standard symbolic expression check
  // Unwrap leading "y(t) = ..." / "f(x) = ..." / "y = ..." when expected is a bare expression.
  const strippedActual = (() => {
    const m = /^\s*[a-zA-Z](?:_?\d+)?(?:\s*\(\s*[a-zA-Z]\s*\))?\s*=\s*(.+)$/.exec(actualTrim)
    return m && !m[1]!.includes('=') ? m[1]!.trim() : actualTrim
  })()
  const expected = parseMath(expectedTrim)
  const actual = parseMath(strippedActual)
  if (!expected || !actual) return undefined

  if (astEquivalent(actual, expected, explicitTol)) {
    if (options.form === 'factored' && !isFactoredAst(actual) && isFactoredAst(expected)) {
      return {
        matches: false,
        kind: 'form',
        message: 'Algebraically equivalent, but not yet in factored form.',
      }
    }
    if (options.form === 'expanded' && hasSumInsideProduct(actual) && !hasSumInsideProduct(expected)) {
      return {
        matches: false,
        kind: 'form',
        message: 'Algebraically equivalent, but expand the expression completely.',
      }
    }
    return { matches: true, kind: 'exact', message: 'Matches the key.' }
  }

  // Concept-specific traps first
  for (const trap of options.traps ?? []) {
    const trapAst = parseMath(trap.expr)
    if (trapAst && astEquivalent(actual, trapAst, explicitTol)) {
      return { matches: false, kind: 'trap', message: trap.cue }
    }
  }

  // Missing constant of integration (+ C / + K)
  const expConst = findAdditiveConstant(expected)
  if (expConst) {
    const aligned = alignVariableCase(actual, expected)
    const actConst = findAdditiveConstant(aligned)
    if (!actConst) {
      const base = substituteVar(expected, expConst, 0)
      if (isConstantDifference(aligned, base, explicitTol)) {
        return {
          matches: false,
          kind: 'constant_c',
          message: 'Your antiderivative matches—don’t forget the constant of integration + C.',
        }
      }
    }
  }

  // Sign flip: actual == -expected
  const negated: Ast = { kind: 'unary', op: '-', arg: expected }
  if (astEquivalent(actual, negated, explicitTol)) {
    return {
      matches: false,
      kind: 'sign',
      message: 'Your structure matches—check your overall sign.',
    }
  }

  // Constant factor / chain-rule slip only for expressions with variables (not plain wrong numbers like 7 vs 5).
  if (collectVars(expected).size > 0) {
    const ratio = isConstantRatio(actual, expected, explicitTol)
    if (ratio !== undefined && !close(Math.abs(ratio), 1, 1e-5)) {
      return {
        matches: false,
        kind: 'factor',
        message: 'Your form matches, but you’re off by a constant factor—check your coefficients or the chain rule.',
      }
    }
  }

  return {
    matches: false,
    kind: 'mismatch',
    message: 'Try again. ' + (options.hint ?? 'Check your signs, setup, and algebra.'),
  }
}

export function checkProperty(actualInput: string, spec: PropertySpec): SymbolicResult | undefined {
  const trimmed = actualInput.trim()
  if (!trimmed) return undefined

  if (spec.kind === 'orthogonal') {
    const vec = parseTuple(trimmed)
    if (!vec || vec.length !== spec.vector.length) return undefined
    const nums = vec.map((n) => evalAst(n, {}))
    if (nums.some((n) => n === undefined)) return undefined
    const values = nums as number[]
    const normSq = values.reduce((s, v) => s + v * v, 0)
    if (normSq < 1e-12) {
      return {
        matches: false,
        kind: 'mismatch',
        message: 'The zero vector is trivial—give a nonzero orthogonal vector.',
      }
    }
    const dot = values.reduce((s, v, i) => s + v * spec.vector[i]!, 0)
    return Math.abs(dot) <= 1e-6
      ? { matches: true, kind: 'exact', message: 'Matches the orthogonality condition.' }
      : {
          matches: false,
          kind: 'mismatch',
          message: 'Try again. ' + (spec.hint ?? 'Compute the dot product and make sure it equals 0.'),
        }
  }

  if (spec.kind === 'ode2') {
    const stripped = (() => {
      const m = /^\s*[a-zA-Z](?:_?\d+)?(?:\s*\(\s*[a-zA-Z]\s*\))?\s*=\s*(.+)$/.exec(trimmed)
      return m && !m[1]!.includes('=') ? m[1]!.trim() : trimmed
    })()
    const expr = parseMath(stripped)
    if (!expr) return undefined
    const variable = spec.variable ?? 't'
    const rhsAst = spec.rhs ? parseMath(spec.rhs) : { kind: 'num' as const, value: 0 }
    if (!rhsAst) return undefined
    // Bind only standard arbitrary integration constants (C, C1, C_1, K, K1, etc.); reject stray variables like q.
    const freeConsts = [...collectVars(expr)].filter((v) => v !== variable)
    if (freeConsts.some((v) => !/^[cCkK](?:_?\d+)?$/.test(v))) {
      return {
        matches: false,
        kind: 'mismatch',
        message: 'Try again. ' + (spec.hint ?? `Write your solution in terms of ${variable} (and integration constants like C_1, C_2 if needed).`),
      }
    }
    const constEnv: Record<string, number> = {}
    freeConsts.forEach((v, i) => {
      constEnv[v] = SAMPLES[(i * 3 + 1) % SAMPLES.length]!
    })
    const h = 1e-4
    const pts = [0.23, 0.71, 1.19, 1.83, -0.47, -1.11]
    let valid = 0
    let maxAbs = 0
    for (const t of pts) {
      const y0 = evalAst(expr, { ...constEnv, [variable]: t })
      const yp = evalAst(expr, { ...constEnv, [variable]: t + h })
      const ym = evalAst(expr, { ...constEnv, [variable]: t - h })
      const rhs = evalAst(rhsAst, { ...constEnv, [variable]: t })
      if (y0 === undefined || yp === undefined || ym === undefined || rhs === undefined) continue
      valid++
      maxAbs = Math.max(maxAbs, Math.abs(y0))
      const d1 = (yp - ym) / (2 * h)
      const d2 = (yp - 2 * y0 + ym) / (h * h)
      const residual = spec.a * d2 + spec.b * d1 + spec.c * y0 - rhs
      const scale = Math.max(1, Math.abs(rhs), Math.abs(y0), Math.abs(d1), Math.abs(d2))
      if (Math.abs(residual) > 5e-5 * scale) {
        return {
          matches: false,
          kind: 'mismatch',
          message: 'Try again. ' + (spec.hint ?? 'Substitute your function and its derivatives back into the ODE.'),
        }
      }
    }
    if (valid < 4) return undefined
    if (spec.nontrivial && maxAbs < 1e-8) {
      return {
        matches: false,
        kind: 'mismatch',
        message: 'Give a nonzero solution to the differential equation.',
      }
    }
    return { matches: true, kind: 'exact', message: 'Satisfies the differential equation.' }
  }

  if (spec.kind === 'derivativeAt') {
    const stripped = (() => {
      const m = /^\s*[a-zA-Z](?:_?\d+)?(?:\s*\(\s*[a-zA-Z]\s*\))?\s*=\s*(.+)$/.exec(trimmed)
      return m && !m[1]!.includes('=') ? m[1]!.trim() : trimmed
    })()
    const expr = parseMath(stripped)
    if (!expr) return undefined
    const h = 1e-5
    const y0 = evalAst(expr, { [spec.variable]: spec.at })
    const yp = evalAst(expr, { [spec.variable]: spec.at + h })
    const ym = evalAst(expr, { [spec.variable]: spec.at - h })
    if (y0 === undefined || yp === undefined || ym === undefined) {
      return {
        matches: false,
        kind: 'mismatch',
        message: 'Your function is not defined at that point.',
      }
    }
    const leftD = (y0 - ym) / h
    const rightD = (yp - y0) / h
    const tol = spec.tolerance ?? 1e-3
    // Require left and right derivatives to agree (rejects cusps/corners like |x| at 0).
    if (Math.abs(leftD - rightD) > Math.max(tol * 2, 1e-2)) {
      return {
        matches: false,
        kind: 'mismatch',
        message: 'Your function is not differentiable at that point (left and right slopes differ).',
      }
    }
    const deriv = (yp - ym) / (2 * h)
    return Math.abs(deriv - spec.value) <= tol
      ? { matches: true, kind: 'exact', message: 'Matches the derivative condition.' }
      : {
          matches: false,
          kind: 'mismatch',
          message: 'Try again. ' + (spec.hint ?? `Check the derivative at ${spec.variable} = ${spec.at}.`),
        }
  }

  return undefined
}

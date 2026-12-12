import type { Canvas, Formula } from '../contracts'

export function calculate(formula: Formula, t: number, x?: number) {
  const stack: number[] = []
  for (const token of formula) {
    if (typeof token === 'number') stack.push(token)
    else if (token === 't') stack.push(t)
    else if (token === 'x') stack.push(x ?? NaN)
    else {
      const right = stack.pop()!
      switch (token) {
        case '+':
          stack.push(stack.pop()! + right)
          break
        case '-':
          stack.push(stack.pop()! - right)
          break
        case '*':
          stack.push(stack.pop()! * right)
          break
        case '/':
          stack.push(stack.pop()! / right)
          break
        case '^':
          stack.push(stack.pop()! ** right)
          break
        case 'ln':
          stack.push(Math.log(right))
          break
        default:
          stack.push(Math[token](right))
      }
    }
    if (!Number.isFinite(stack.at(-1))) return undefined
  }
  return stack[0]
}

export function pulse(area: number, width: number) {
  return { width, height: area / width, area }
}

export const impulse: Canvas = {
  kind: 'canvas',
  version: 1,
  title: 'How can a shorter push have the same effect?',
  control: { label: 'Pulse width', min: 0.125, max: 1, start: 1, step: 0.125 },
  blocks: [
    {
      kind: 'note',
      text: 'Imagine a hammer striking a cart. Halve the contact time and watch the force needed for the same change in momentum.',
    },
    { kind: 'pulse', area: 1 },
    {
      kind: 'note',
      text: 'Impulse is the area under the force curve. Shrink the width toward zero while keeping unit area. The limit is the Dirac delta, a distribution. Each rectangle here is a finite approximation.',
    },
  ],
  question: {
    ask: 'If the width drops to 0.05, what height would keep the area at 1?',
    why: 'Width × height = 1, so the height must be 1 / 0.05 = 20.',
    check: { value: 20, hint: 'Multiply your height by 0.05. Does it give unit area?' },
  },
}

export const sampling: Canvas = {
  kind: 'canvas',
  version: 1,
  title: 'What does the delta pick out?',
  control: { label: 'Impulse location', min: -2, max: 2, start: 1, step: 0.1 },
  blocks: [
    {
      kind: 'note',
      text: 'Slide the impulse along $f(x)=x^2$. Think of it as a probe. Integrating the product with a unit delta at a picks out just the value at a.',
    },
    { kind: 'curve', label: 'f(x) = x²', x: [-2, 2], y: [0, 5], formula: ['x', 'x', '*'], probe: true },
    { kind: 'value', label: 'Integral', formula: ['t', 't', '*'] },
    { kind: 'note', text: '$\\int_{-\\infty}^{\\infty} f(x)\\,\\delta(x-a)\\,dx=f(a)$' },
  ],
  question: {
    ask: 'Where else does the probe give the same value as it does at 1?',
    why: 'At −1. Squaring either 1 or −1 gives 1.',
    check: { value: -1 },
  },
}

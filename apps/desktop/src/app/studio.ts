import { blankWork, type Activity, type Entry, type Subject } from '../contracts'
export { distribution, trajectory, plotValues, navigateWork } from '../teaching-tools'
export { shareFocus, parseLesson, parseFiling } from '../agent'

export function starter(math: boolean): Activity[] {
  return math
    ? [
        {
          kind: 'steps',
          title: 'Solve y′ + 2y = 6 with y(0) = 1',
          steps: [
            {
              ask: 'What factor turns the left side into a product derivative?',
              check: {
                rate: 2,
                variable: 't',
                hint: 'Differentiate your factor. Does the coefficient have the same sign and size as the one on y?',
              },
              why: 'We need μ′ = 2μ. Choose $μ = e^{2t}$. The product rule now gives $(e^{2t}y)^{\\prime} = 6e^{2t}$.',
            },
            {
              ask: 'Integrate both sides. Where does the constant go?',
              why: '$e^{2t}y = 3e^{2t} + C$. Dividing by e^{2t} gives $y = 3 + Ce^{-2t}$.',
            },
            {
              ask: 'Use y(0) = 1. What happens as time grows?',
              why: '1 = 3 + C, so $y = 3 - 2e^{-2t}$. The solution rises to 3. Check by substitution, then try changing the initial value on the slope field.',
            },
          ],
        },
        { kind: 'ode', title: 'Which initial values give a decreasing solution?', a: -2, b: 6, initial: 1 },
        {
          kind: 'quiz',
          title: 'Which roots give a decaying oscillation?',
          choices: ['−1 ± 2i', '1 ± 2i', '−1 and −2'],
          answer: '−1 ± 2i',
          why: 'The negative real part creates decay. The nonzero imaginary part creates oscillation.',
        },
        {
          kind: 'cards',
          title: 'Linear systems',
          cards: [
            {
              ask: 'When is a planar linear equilibrium a saddle?',
              why: 'Two real eigenvalues of opposite signs. Equivalently, the determinant is negative.',
            },
            {
              ask: 'What does a repeated eigenvalue with only one eigenvector require?',
              why: 'A generalized eigenvector for a second independent solution.',
            },
          ],
        },
        {
          kind: 'diagram',
          title: 'Classify a second-order homogeneous linear ODE with constant coefficients',
          nodes: [
            'Characteristic polynomial',
            'Find the roots',
            'Distinct real → two exponentials\nRepeated → include t times the exponential\nComplex pair → sine and cosine with an exponential envelope',
          ],
        },
      ]
    : [
        {
          kind: 'plot',
          title: 'How does the cutoff change the shaded area?',
          family: 'normal',
          a: 50,
          b: 10,
          x: 60,
        },
        {
          kind: 'steps',
          title: 'Estimate a population mean',
          steps: [
            {
              ask: 'A random sample of 36 from a normal population has mean 10. Known σ = 3. What is the standard error?',
              check: { value: 0.5, hint: 'Use the square root of the sample size in the denominator.' },
              why: 'The standard deviation of the sample mean is σ/√n = 3/6 = 0.5.',
            },
            {
              ask: 'Which critical value gives a central 95% interval?',
              why: 'Leave 2.5% in each tail. The 97.5th percentile of the standard normal is about 1.96.',
            },
            {
              ask: 'Find and interpret the interval.',
              why: '10 ± 1.96 × 0.5 gives [9.02, 10.98]. In repeated sampling, about 95% of intervals made this way cover the fixed mean.',
            },
          ],
        },
        {
          kind: 'quiz',
          title:
            'Ten independent trials each succeed with probability 0.3. What is the expected number of successes?',
          answer: '3',
          why: 'Each trial contributes 0.3 in expectation. Multiply by 10.',
        },
        {
          kind: 'cards',
          title: 'Sampling and inference',
          cards: [
            {
              ask: 'What changes when you quadruple the sample size?',
              why: 'For independent observations with the same variance, the standard error of the mean halves.',
            },
            { ask: 'What is a Type I error?', why: 'Rejecting a true null hypothesis.' },
          ],
        },
        {
          kind: 'diagram',
          title: 'From data to a test decision',
          nodes: [
            'State the null and alternative',
            'Check assumptions',
            'Standardize the observed statistic under the null',
            'Find the tail area specified by the alternative',
            'Compare the p-value with α',
          ],
        },
      ]
}

export function localEntry(tool?: Activity): Entry {
  return {
    origin: 'local',
    question: '',
    tool,
    work: blankWork,
    refs: [],
    text:
      tool?.kind === 'plot'
        ? 'Predict which way the area will move, then drag the cutoff. Try changing the spread while keeping the cutoff fixed.'
        : tool?.kind === 'ode'
          ? 'Change the initial value. Where does the slope switch sign?'
          : tool?.kind==='canvas'
            ? tool.blocks.find(block=>block.kind==='note')?.text??'Change the setting and watch what moves.'
          : tool
            ? 'Try a prediction before revealing the next step. You can ask about this exact point at any time.'
            : 'Add course materials or tell me what you want to practice. Ask for one problem, a study path, or a hint.',
  }
}

export function calibrationIntro(): Entry {
  const intro = localEntry()
  intro.text =
    'What would you like to be able to do? I’m finding your starting point. Would you like me to explain the method first, or do you know it already and want to practice?'
  return intro
}
export function newSubject(id: string, name: string, goal = '', deadline = ''): Subject {
  return {
    id,
    name,
    goal,
    deadline,
    topics: [],
    version: 1,
    active: 'first',
    sources: [],
    threads: [{ id: 'first', name: 'Getting started', current: 0, draft: '', entries: [calibrationIntro()] }],
  }
}

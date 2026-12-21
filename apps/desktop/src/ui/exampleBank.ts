import { bankEntry, type BankEntry } from '../contracts'

// Invented Statistics entries shared by the dev-only examples, the visual check subject and
// tests. Duplicate titles (vc-working-ci, vc-dup-ci) and one teacher suggestion are deliberate.
const raw: unknown[] = [
  {
    "id": "vc-suggested-se",
    "kind": "formula",
    "title": "Standard error of the mean",
    "body": "$$\\sigma_{\\bar{x}} = \\frac{\\sigma}{\\sqrt{n}}$$\n\nHow much $\\bar{x}$ varies from sample to sample: it shrinks as $n$ grows.",
    "source": {
      "kind": "teacher",
      "label": "Suggested by the teacher"
    },
    "status": "unverified",
    "by": "teacher",
    "createdAt": 1797300000000,
    "updatedAt": 1797300000000,
    "symbols": [
      {
        "symbol": "\\sigma_{\\bar{x}}",
        "meaning": "Standard error of the sample mean",
        "color": "mint"
      },
      {
        "symbol": "\\sigma",
        "meaning": "Population standard deviation",
        "color": "sky"
      },
      {
        "symbol": "n",
        "meaning": "Sample size",
        "color": "violet"
      }
    ]
  },
  {
    "id": "vc-suggested-pi",
    "kind": "formula",
    "title": "Suggested: prediction interval",
    "body": "$$\\bar{x} \\pm t_{\\alpha/2,n-1} s\\sqrt{1+\\frac{1}{n}}$$\n\nCovers one future observation, so it is wider than a confidence interval for the mean.",
    "source": {
      "kind": "teacher",
      "label": "Suggested by the teacher"
    },
    "status": "unverified",
    "by": "teacher",
    "createdAt": 1797300000000,
    "updatedAt": 1797300000000,
    "symbols": [
      {
        "symbol": "\\bar{x}",
        "meaning": "Sample mean",
        "color": "sky"
      },
      {
        "symbol": "t_{\\alpha/2,n-1}",
        "meaning": "Critical t value",
        "color": "clay"
      }
    ]
  },
  {
    "id": "vc-working-ci",
    "kind": "formula",
    "title": "Two-sided 100(1 - α)% CI on μ",
    "body": "$$\\bar{x} \\pm t_{\\alpha/2,n-1}\\frac{s}{\\sqrt{n}}$$\n\nUse when the population standard deviation is unknown.",
    "source": {
      "kind": "learner",
      "label": "Seeded for this check"
    },
    "status": "confirmed",
    "by": "learner",
    "createdAt": 1797300000000,
    "updatedAt": 1797300000000,
    "symbols": [
      {
        "symbol": "\\bar{x}",
        "meaning": "Sample mean",
        "color": "sky"
      },
      {
        "symbol": "t_{\\alpha/2,n-1}",
        "meaning": "Critical t value with n - 1 degrees of freedom",
        "color": "clay"
      },
      {
        "symbol": "s",
        "meaning": "Sample standard deviation",
        "color": "gold"
      },
      {
        "symbol": "\\sqrt{n}",
        "meaning": "Square root of the sample size",
        "color": "violet"
      }
    ],
    "appliesWhen": "The population standard deviation σ is unknown and the sample is roughly normal.",
    "mistake": "Used z instead of t when σ was unknown.",
    "topic": "Confidence intervals",
    "pinned": true
  },
  {
    "id": "vc-kept-pi",
    "kind": "formula",
    "title": "100(1 - α)% prediction interval for one future value",
    "body": "$$\\bar{x} \\pm t_{\\alpha/2,n-1} s\\sqrt{1+\\frac{1}{n}}$$\n\nWider than the CI for μ: it has to cover one new observation, not just the mean.",
    "source": {
      "kind": "learner",
      "label": "Seeded for this check"
    },
    "status": "confirmed",
    "by": "learner",
    "createdAt": 1797300000000,
    "updatedAt": 1797300000000,
    "symbols": [
      {
        "symbol": "\\bar{x}",
        "meaning": "Sample mean",
        "color": "sky"
      },
      {
        "symbol": "t_{\\alpha/2,n-1}",
        "meaning": "Critical t value with n - 1 degrees of freedom",
        "color": "clay"
      },
      {
        "symbol": "s",
        "meaning": "Sample standard deviation",
        "color": "gold"
      },
      {
        "symbol": "\\sqrt{1+\\frac{1}{n}}",
        "meaning": "Extra width for one new observation",
        "color": "violet"
      }
    ],
    "appliesWhen": "The target is one future observation rather than the mean.",
    "mistake": "Forgot the 1 under the square root.",
    "topic": "Prediction intervals"
  },
  {
    "id": "vc-dup-ci",
    "kind": "formula",
    "title": "Two-sided 100(1 - α)% CI on μ",
    "body": "$$\\bar{x} \\pm z_{\\alpha/2}\\frac{\\sigma}{\\sqrt{n}}$$\n\nUse when the population standard deviation is known.",
    "source": {
      "kind": "learner",
      "label": "Seeded for this check"
    },
    "status": "confirmed",
    "by": "learner",
    "createdAt": 1797300000000,
    "updatedAt": 1797300000000,
    "symbols": [
      {
        "symbol": "\\bar{x}",
        "meaning": "Sample mean",
        "color": "sky"
      },
      {
        "symbol": "z_{\\alpha/2}",
        "meaning": "Critical z value",
        "color": "clay"
      },
      {
        "symbol": "\\sigma",
        "meaning": "Known population standard deviation",
        "color": "mint"
      }
    ],
    "appliesWhen": "The population standard deviation σ is known.",
    "topic": "Confidence intervals"
  },
  {
    "id": "vc-def-residual",
    "kind": "definition",
    "title": "Residual",
    "body": "The difference between an observed value and the value predicted by the model:\n$e = y - \\hat{y}$.",
    "source": {
      "kind": "learner",
      "label": "Seeded for this check"
    },
    "status": "confirmed",
    "by": "learner",
    "createdAt": 1797300000000,
    "updatedAt": 1797300000000,
    "symbols": [
      {
        "symbol": "e",
        "meaning": "Residual for one observation"
      },
      {
        "symbol": "\\hat{y}",
        "meaning": "Fitted value from the model"
      }
    ],
    "topic": "Regression"
  },
  {
    "id": "vc-const-g",
    "kind": "constant",
    "title": "Gravity at sea level",
    "body": "$g = 9.8\\ \\mathrm{m/s^2}$",
    "source": {
      "kind": "learner",
      "label": "Seeded for this check"
    },
    "status": "confirmed",
    "by": "learner",
    "createdAt": 1797300000000,
    "updatedAt": 1797300000000,
    "symbols": [
      {
        "symbol": "g",
        "meaning": "Acceleration due to gravity",
        "color": "mint"
      }
    ],
    "topic": "Constants"
  },
  {
    "id": "vc-table-z",
    "kind": "table",
    "title": "Common normal critical values",
    "body": "| Confidence | $z_{\\alpha/2}$ |\n| --- | --- |\n| 90% | 1.645 |\n| 95% | 1.96 |\n| 99% | 2.576 |",
    "source": {
      "kind": "learner",
      "label": "Seeded for this check"
    },
    "status": "confirmed",
    "by": "learner",
    "createdAt": 1797300000000,
    "updatedAt": 1797300000000,
    "topic": "Normal distribution"
  },
  {
    "id": "vc-rule-chain",
    "kind": "rule",
    "title": "Chain rule",
    "body": "$\\frac{d}{dx} f(g(x)) = f'(g(x)) g'(x)$\n\nDifferentiate the outside and multiply by the derivative of the inside.",
    "source": {
      "kind": "learner",
      "label": "Seeded for this check"
    },
    "status": "confirmed",
    "by": "learner",
    "createdAt": 1797300000000,
    "updatedAt": 1797300000000,
    "symbols": [
      {
        "symbol": "f'(g(x))",
        "meaning": "Derivative of the outer function at the inner function",
        "color": "clay"
      },
      {
        "symbol": "g'(x)",
        "meaning": "Derivative of the inner function",
        "color": "sky"
      }
    ],
    "topic": "Derivatives"
  }
]

export const exampleBank: BankEntry[] = raw.map((entry) => bankEntry.parse(entry))

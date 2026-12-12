# Guided practice in Blueprint · December 12, 2026

The running desktop frontend used the current Drafting Room shell in macOS WebKit. The subject, storage bridge and teacher responses were synthetic. The model name in the screenshots is a fixture. No Google account, private course or quota was used.

## Two ways into the Dirac delta

At 1300 × 860 the slider and the graph fit together. A width of 0.25 gives height 4 and unit area. The dashed reference stays fixed. Halving the width again doubles the height. The rectangles are finite approximations.

![The impulse demonstration in Blueprint](guided-practice/impulse.png)

The second demonstration moves a probe along a parabola. At 1.4 the graph and integral read 1.96. The learner can test the same claim at −1.4. Also inspected [Paper](guided-practice/paper.png) and the scrolling workbench at 125% zoom.

| Sampling in Blueprint | Feedback on a sign error |
| --- | --- |
| ![A probe on a parabola](guided-practice/sampling.png) | ![An editable first step and a targeted hint](guided-practice/feedback.png) |

## What the checks established

- The [first-use sharing review](guided-practice/consent.png) shows the submitted answer, scope and quota notice. Cancel sends nothing. Enter submits a step and Shift+Enter adds a line. The teacher request excludes the chat draft, a private answer in the other exercise and unrevealed solutions.
- A simulated sign error received feedback beside the field. Changing the answer allowed a retry. A suggested next step could be taken without revealing the solution. Going back restored the answer.
- Checked edited work during a delayed reply, stopping and retrying, selecting a diagram step, and discussing the modified initial value of a scratch copy. The main exercise and unsent chat survived. Local checks abstained for unfamiliar algebra.
- The prompt examples passed the same activity validation as teacher replies. Tests cover malformed expressions, undefined arithmetic, canvas restoration, common axes and source exclusions.
- Four focused suites passed 64 tests. The full check passed TypeScript, 10 architecture controls, 167 Vitest tests and 36 Rust tests. Eleven opt-in native checks remained ignored. The macOS bundle built successfully with Vite dependency annotation and chunk size warnings.

## Evidence still needed

Use a live teacher to ask what the delta means, then explain which part still feels unclear. Observe whether it independently selects and changes representations, and whether its feedback on an incorrect step is timely and accurate. Ask a learner to identify what they shared and solve a different impulse problem unaided. No live model, independent learner, personal subject restart in the packaged app or complete assistive technology review was used here.

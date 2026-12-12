# Teaching alongside an unfinished exercise · December 12, 2026

The running desktop frontend used the Drafting Room shell in macOS WebKit with synthetic subjects, in-memory saves and simulated teacher replies. The screenshots show what the app does with a supported reply. The model name is part of the fixture. No account, learner documents or personal quota were used.

## A question about spread

At 1300 × 860 on Blueprint the exercise stays open. Increasing the sample size from 25 to 100 halves the standard error from 2 to 1. Plotting both curves on one scale makes that change visible. The dashed and solid lines have a numerical key. The feedback buttons moved above the graph so the learner can change direction without first scrolling past the drawing.

![Blueprint comparison on a shared scale](adaptive-teaching/comparison.png)

| Compact chat at 540 × 520 | Pointing to the original step at 670 × 760 |
| --- | --- |
| ![The reply opens its explanation](adaptive-teaching/chat.png) | ![Product rule hint with an unfinished answer](adaptive-teaching/point.png) |

In compact chat, **View explanation** initially scrolled the feedback controls behind the sticky workbench header. The [corrected view at 540 × 520](adaptive-teaching/opened.png) keeps all three actions visible. With a simulated reduced-motion preference, the comparison and Redraw left both curves visible and started zero SVG animations.

The [worked example at 125% zoom](adaptive-teaching/example.png) has its own response. The sheet scrolls to the rest of the exercise. Also checked two initial values on Paper. Against each solid canvas the two curve colors measure at least 9.2:1 on Blueprint and 5.7:1 on Paper. This spot check omits grid overlays.

## Interaction checks

- Simulated changing the comparison to 64, asking for a different explanation, dismissing it and reopening the first graph at 64. Editing, reopening and dismissing made no teacher requests. The follow-up included the changed comparison.
- Checked compact pane switching, focus on return, keyboard activation, refusal to replace an unsent question, independent quiz selections, and explicitly including just one answer. The original step and its private answer survived.
- A second-page diagram reference originally lost its target after paging back. **View explanation** now returns to the named node. After advancing an exercise, an earlier pointer shows the original prompt in a separate review.
- Simulated an unsupported visual, a late reply after dismissal, work edited during generation, a removed source and a fresh conversation. Unusable actions leave the text and the original activity intact. The suite also covers interruption, draft recovery and saved subjects.
- Four focused suites passed 51 tests. The full check passed TypeScript, 10 architecture controls, 154 Vitest tests and 35 Rust tests. Eleven opt-in native tests stayed ignored. The macOS bundle built successfully. Vite reported dependency annotation and chunk size warnings.

## Still to verify

Try the same question with a live teacher, then ask where the square root comes from, request a hint only and ask for a direct answer. Check whether the teacher chooses a useful demonstration independently and adapts without revealing an unfinished answer. The guided examples above cannot establish that.

Ask a learner to find the next action, explain which work was shared and solve a related question unaided. No independent learner trial, packaged-app session with a real subject or complete assistive technology review took place.

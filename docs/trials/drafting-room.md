# Drafting Room experience review · December 12, 2026

Manywise 0.1.0 on macOS 26.3, with Node 26.9.0 and pnpm 10.34.10. The first trial used synthetic Operating Systems work and the offline scripted teacher. The integration trial below used a synthetic differential equations course. The [interactive study](../design/drafting-room.html#chat) supplied the visual reference. The app keeps the original M/W book and uses a darker navy for Blueprint.

## The first exchange

Select **Appearance → Drafting Room**, expand **Operating Systems example**, open the worker timeline and mark step 3. Start a question and use **What is a wait list?**. The typed question remains available. **B · Wait list** in the reply brings the current value into focus. The list is empty at step 2. The signal still reads **Not sent**.

![The worker timeline in Blueprint with the wait list focused and an unfinished question](drafting-room/blueprint.png)

![The same exchange on Paper](drafting-room/paper.png)

At 540 × 520 the same work fits one pane at a time. Selecting **C · Signal** returns focus to the question and shows the removable prefix. The screenshots here and below are from the running desktop frontend in Chrome with a simulated storage bridge.

| Inspect the list | Pin the signal |
| --- | --- |
| ![B focused on the drawing](drafting-room/compact.png) | ![Question with a removable Signal prefix](drafting-room/question.png) |

## Across the subject

| Surface | What was checked |
| --- | --- |
| [Progress](drafting-room/progress.png) | The suggestion uses the actual path. Switching Map and List keeps the topic and evidence. |
| [Photo export](drafting-room/export.png) | The same drawing controls open and close the sheet. The local question stays with Event subscriptions. |
| [Artifacts](drafting-room/artifacts.png) | A teacher note and card, a diagram and two independent practice copies retain their type, source and topic. Canceling Upload leaves the search intact. |
| [Saved diagram](drafting-room/diagram.png) | Numbered marks correspond to the steps in the saved text. Longer sequences page through four steps at a time. |

## Operating Systems checks

- **Native storage.** Built a separate debug app with identifier `local.manywise.draftingtrialfa2d`. Selected Paper, marked step 3, began a question, asked the suggested question and inspected B. Pinned Signal, switched to Blueprint and saved one reply. After closing and reopening, the mode, marked step, reply and unfinished question returned. The temporary pin cleared. Artifacts contained one note with the expected title, topic and reply. On the final navy build, a background WebKit window could leave the illustration masked indefinitely. Added a visibility check and a cleanup timer, reproduced the suspended animation in a test and reopened the packaged trial. All four objects appeared with the saved prediction and question intact. The ordinary practice database stayed closed.
- **Running UI.** Ran `pnpm dev:demo` and `pnpm dev` separately. Exercised both stocks at 1300 × 860 and 540 × 520 with keyboard activation. Canceled the hint preview with Escape, submitted a wrong prediction, moved registration earlier, replayed, saved a copy and undid a correction. Stopped and retried a reply. A simulated journal write failure kept the draft visible and Retry save recovered it. A simulated bridge reload restored the draft and marker.
- **Layout and motion.** Checked the contour and paint passes, reduced motion, 21 px root text and the layout equivalent of 200% zoom using half-size CSS viewports at double pixel density. At the smallest size the text keys move below the drawing and matching letters stay on the leaders. The grid is clipped at the sheet edge. Short windows scroll to reveal the rest of the exercise. The initial review found a focus race on pane changes and misplaced contours on translated diagram nodes. Both have regression coverage.
- **Contrast.** Using sRGB relative luminance on the solid canvas tokens, primary and secondary text measure 14.8:1 and 9.1:1 on Blueprint, 13.0:1 and 6.8:1 on Paper. These spot checks exclude composited backgrounds and disabled controls.
- **Build and tests.** The baseline passed 61 Vitest and 7 Rust tests. Before integrating personal subjects, `pnpm check` passed TypeScript, 10 architecture controls, 87 Vitest and 7 Rust tests. Focused checks included delayed responses, keyboard resizing, stale references, zero-request gestures, interrupted work, recovery, assistance and distinct follow-ups. The production web build, macOS app build and `git diff --check` passed. Vite reported dependency annotation warnings and a PDF chunk above 500 kB. The packaged icon matches the generated ICNS and the T3 Code project icon file matches the generated PNG.

## Personal subjects after integration

The new home screen opens personal subjects. A folder keeps its color on the shelf and in the subject tab. In Learn, the proposal and the workbench share the same conversation. Changing a graph or redrawing a diagram leaves the draft and teacher request count alone.

![A synthetic slope field lesson on Blueprint](drafting-room/slope-field.png)

![The binomial example on Paper](drafting-room/binomial.png)

| Chat at 540 × 520 | Reviewing a practice copy |
| --- | --- |
| ![Narrow subject chat with Open workbench](drafting-room/subject-chat.png) | ![Numbered diagram in a review dialog](drafting-room/activity-review.png) |

- In isolated Chrome windows, ran the desktop frontend on both stocks at 1300 × 860 and 540 × 520, with reduced motion on the narrow windows. Also checked large text on Blueprint and a narrow Iris window. The bridge simulated Google setup, a folder, saves and a delayed reply. No account was contacted. Checked setup, folder and materials dialogs, folded navigation, proposal acceptance, plots, a slope field, cards, worked steps, a quiz, a diagram, all four destinations, review, message preview and returning to an unsent draft from the shelf.
- Narrow controls originally clipped the model name. Folder and model controls now use named icons at that width. Escape from an activity now interrupts the pending reply and focuses the visible draft. Escape inside Appearance closes only that panel. Focused tests cover both, including a follow-up typed while waiting.
- Repeated the scripted exchange through the new **Operating Systems example** entry point in demo and saved practice. In saved practice, also rechecked the marker and draft after a simulated restart, reply saves, Photo export, replay, correction, failed saves and retry at both window sizes.
- The integrated `pnpm check` passed TypeScript, 10 architecture controls, 131 Vitest tests and 34 Rust tests. Eleven opt-in native tests stayed ignored. The production web and macOS builds passed via `pnpm build`. Vite reported dependency annotation and chunk size warnings. The generated ICNS matched the bundled icon and the project PNG matched T3 Code’s icon file. The installed app and personal courses were left untouched.

## Evidence still needed

No person tried the app uncoached. Ask a learner to point out the next action, identify the part the teacher meant, explain exactly what will be shared and find their previous answer after a restart. Record their words before drawing conclusions about understanding or transfer.

No live model, real course documents or learner data were used. Native WebKit zoom, a full assistive technology pass and the rendered T3 sidebar icon remain unverified. See [continuity checks](continuity.md) for earlier storage and PDF trials.

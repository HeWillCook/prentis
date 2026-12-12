# Drafting Room for Manywise

The teacher and learner share a sheet of paper. A word in the conversation can point to a particular part of the work. A learner can point back, ask a question and keep their place. This is the interaction to preserve even if the colors, spacing or lesson change.

## Design reference

Open the [interactive chat](../../design/drafting-room.html#chat) in a browser. Choose **What happens next?** to watch a pollen tube appear inside the same lily. Choose **B · Stigma** in the reply, remove the reference in the composer, then try the Guitar and Computing tabs. Use **Redraw** and **Blueprint**. Select the Manywise wordmark to inspect the [folder shelf and other views](../../design/drafting-room.html). The study is self-contained, with scripted turns and hand-authored SVG. Treat it as a visual and interaction reference. Keep its sample data out of saved practice.

## First working experience

Open **Learn → Missed wake-ups** in the real desktop app. The learner has predicted step 3 and begun explaining why. They ask “What is a wait list?” The teacher replies directly. A small **B · Wait list** link beside the reply points to the matching label on the live timeline. Press it to bring the drawing into focus. Pick **C · Signal** there to ask a different question. The composer shows exactly which label will go with the message. The learner can remove it before sending.

The drawing reflects the current step. Before the prediction is checked, a closer look may show who is registered *now*. It must leave the result of the next signal for the learner to predict. After feedback, the learner can move registration earlier and replay the changed order. The drawing and explanation should make it possible to see why a queued item and a delivered notification are different. Keep the original response available. This is the desktop counterpart to drawing the next layer inside the lily.

## Visual decisions

| Surface | Direction |
| --- | --- |
| Desk | One slightly raised sheet with a fine edge and a narrow colored folder strip. Use the current subject name and icon. Keep secondary navigation collapsible. |
| Paper | Warm ivory `#fffef8`, ink `#122f5e`, cobalt `#194dbb`. Use a faint 16 px grid with major lines every 80 px and small ruler ticks on the drawing surface. Keep paragraphs on plain paper. |
| Blueprint | Deep navy `#101f36`, light ink `#edf3fc` and quiet blue guides. The darker stock keeps the original pigments distinct. Keep the illustration colorful, with a warm note and dark writing. Check contrast in each mode. |
| Color | Mint, clay, violet and ochre distinguish folders. Reuse the study’s paired pigments for drawings and diagram keys. Reserve status icons and text for evidence. A folder’s color carries no judgment. |
| Conversation | Learner messages sit on pale blue, right-aligned slips. Teacher replies sit directly on paper with a small pen spark, a byline and inline references. One or two relevant follow-ups sit above the ruled composer. Keep text selectable and usable at enlarged sizes. |
| Workbench | A figure number and descriptive title, interactive drawing, controls and one lightly taped note. Use handwriting only for a short takeaway. Keep instructions, feedback, labels and long text in legible type. Match each reference by letter and name as well as color. |
| Motion | On first appearance, draw fine contours over about 1 s, then overlap short brush passes along the individual shapes for about 1 s. Keep ink on top. No expanding circle, pointer-driven coloring or progress-based coloring. Animate only new marks during a follow-up. Finish immediately on interaction or reduced motion. Return visits show the complete drawing. **Redraw** deliberately repeats the visual effect. |

## Scope and decisions to revisit

- The next build covers the existing macOS app, beginning with chat and the workbench. Carry the same treatment across Welcome, Progress, Topics, Artifacts, Photo export, review and local teacher help. Use the existing demo and saved practice paths.
- **Rollout.** Drafting Room is the only appearance for personal subjects, saved practice and the demo. Start on Blueprint with raised keys under the [product decision](../../../PRODUCT.md#motivation). Existing light and dark preferences select Paper and Blueprint respectively. Keep each learner’s key height and ignore previous palette choices.
- The study shows the future breadth of Manywise. Today the stored subject is Operating Systems with two fixed conversation IDs. Use the real data. A persistent multi-subject shelf, arbitrary new threads, garden growth, AI-generated scenes and a live provider each need additional capabilities. Leave those controls out until they work.
- The next drawing after the timeline should be the lily with a pollen-tube cutaway. It tests whether the same pointing and animation patterns work outside a timeline. Keep it in an isolated example until subject storage supports it. A future teacher can propose validated parts, labels and allowed actions as data. Follow [architecture](../../../ARCHITECTURE.md#ownership-and-trust) before introducing a new tool or scene protocol.

## Acceptance

A learner should be able to answer “Which part does the teacher mean?”, “What will I share?” and “Where did my answer go?” from the screen. Verify the sequence above on a narrow and a wide window, in both appearances, by keyboard and with motion reduced. Repeat after a save and restart. Record observations separately from automated results.

[Implementation plan](../plans/2026-12-12-drafting-room.md) · [Experience review](../../trials/drafting-room.md) · [First lesson](2026-12-11-manywise-poc-design.md#the-first-lesson)

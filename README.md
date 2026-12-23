<img src="assets/icon.svg" width="64" height="64" alt="">

# Prentis

Prentis is a desktop learning workspace where you and a teacher plan a path together, practice one step at a time and revisit earlier work.

**macOS personal study preview.** Start a subject locally or use your own Google sign-in for live lessons through Antigravity. The original Operating Systems example uses a separate scripted teacher.

## Start a subject

1. Open **Set up my teacher** or **Teacher** and check the connection. Choose your existing official CLI at `~/.local/bin/agy` or install the pinned version in Prentis after reviewing [Google’s terms](https://antigravity.google/terms/). Use a personal Google account with Gemini quota. Google handles sign-in. Both choices run headlessly during lessons and share the CLI’s account. No Terminal session is required.
2. Choose **New subject** and give it a name. Choose a private folder for its files and drafts. In **Learn**, tell your teacher what you want to do, what feels hard and any time constraints. For example, “I know z-scores but confuse standard deviation and standard error. Help me see how sample size changes a tail probability. I have 20 minutes.”
3. Use **Add materials** to copy files or **Subject folder** to include files already there. Your teacher can consult them on every message in this subject, including after reopening. With files and an empty draft, **Plan my first lesson** can start the conversation. [How the folder works](#subject-folders).
4. Press **Enter** or **Send** to message the teacher directly. **Shift+Enter** adds a line. **Stop** or **Escape** interrupts the reply and restores your question. Stopping cannot retract data already sent. The composer names the provider and shows how many files you added. While the teacher works, you can switch subjects, review artifacts, practice or type a follow-up. Press **Steer** or **Enter** to interrupt and resend the question with your new direction. Both requests can count toward quota. Leave the draft unsent to keep it for later.
5. Answer the teacher’s follow-up or ask to start. Review the proposed path and choose **Start this step** or **Suggest a change**. Work on a single activity beside the conversation. Ask about a step, change a graph, or check your reasoning. The teacher can switch to a better example in the same chat. Reopen an earlier activity to recover its state. Generated math and answer keys can be wrong. Self-checks do not award mastery.

**Ask while you work.** Try “Why does a larger sample make the average less spread out?” The teacher can point to a step, add a worked example or compare two curves on the same axes. In compact chat, choose **View explanation**. Try changing the comparison with the slider or number field. Your original exercise stays open.

- Say what made sense and where you got lost. **Adjust this** and **Try another way** prepare an editable message. You decide when to send it.
- **Dismiss** closes the explanation locally. **Show again** on the reply brings it back. After you move on, you can review it separately.
- The next message can include the current step and visible explanation settings. Unsent answers stay local. **Include my work** or **Include example answer** copies that response into the message for review.

**Check a step in the workbench.** Choose a mode in the workbench header or a practice copy.

- **Guided**: press Enter in the answer field or choose **Send step**. An exact match with the answer key is confirmed locally without contacting Google. Any other submission sends the current answer, visible activity and normal subject context to Google. Each can use quota. Shift+Enter adds a line. Your chat draft and other answers stay out of the submission. **Discuss this view** sends the current settings or selected diagram step. Typing, dragging and redrawing alone send nothing.
- **Independent** checks supported choices, numbers, fractions and simple exponentials locally. For open reasoning, reveal when ready to compare. **Explore** keeps the answer box free for notes without checks.
- Feedback appears beside your work. Revise and press Enter again, or choose **Next step** when offered. A guided check is also saved in Learn, even from a practice copy. Stop leaves your answer editable. A check never changes mastery.

**Get unstuck without the answer.** The problem card has these actions:

- **Hint** asks for a nudge. **Another hint** names the method, then sets up the computation. No hint gives the result, and the button goes away after the third.
- **Walk me through it** works a nearby example.
- **Show step** reveals the worked answer.
- **Next exercise** appears once the last step is done or shown, and asks for a fresh problem.

If a reply would give away a later answer, the number shows as ▢ or the walkthrough part is hidden. **Show anyway** reveals it and is remembered as seeing the answer.

**The teacher remembers.** Manywise keeps a private record of each checked step and the help it took. Your teacher sees a short summary of that record, and your profile notes, with every message. It uses the summary to:
- resume where you left off;
- avoid repeating what you already know;
- offer one fresh question the next day when something took help;
- set a step aside under **Come back to** when you're stuck and the deadline makes other topics worth more. **Stay on this** undoes that.

When the teacher saves something, such as a date for your overview, a path change or a note about how you learn, the reply says so with **Undo**. Finishing an exercise moves your path along on its own. Only a clean match with the answer key counts as independent.

Prentis keeps up to two recent subject conversations open in Antigravity while the app runs. One teacher can answer at a time. A new session starts after an interruption during generation, a change of account, model or materials, or when the process closes. A fresh session can receive up to three eligible turns from this visit. Your saved lessons and drafts stay in the project.

**Progress** is the subject's overview. It shows what you're preparing for, with dates and days left, plus the scores or materials that matter for that kind of goal. It also lists the next exercise, what to watch for, what to come back to, and the path in map or list form. Each path step is labelled from your checked work: Not checked, With help, Reviewed by teacher, Independent or Parked. Edit any date, score or material there without asking the teacher. **Your profile** lists the notes your teacher keeps on how you learn best. Those notes are shared across subjects but never include what you studied, and you can edit or remove any of them. **Learn** keeps one conversation and your workbench. **Topics** includes past work even after a change of plan. **Artifacts** separates uploads and created activities. Opening an activity there makes a scratch copy. **Use in Learn** brings it into the conversation for fresh practice. Existing subjects retain their previously active conversation and older histories. Use **Plan with my teacher** to replace an earlier starter path.

Click the model name or the sliders icon in a narrow window to switch Gemini models. Antigravity is the only connected provider. You can practice and review saved activities without a Google connection.

The supported CLI is 1.5.30 on macOS. If your existing CLI updates, use the managed version. No automatic API key or AI credit fallback. Google may retain or review shared interactions. Removing a file reference leaves the original and any teacher notes on disk. It cannot retract sent prompts or erase saved conversations. See the [live trial and limitations](docs/trials/provider.md).

## Subject folders

The whole course directory travels with you. Close the subject, copy the folder, then use **Open folder** on the other Mac. The app checks the saved subject before updating its shortcut. Work in one copy at a time. If a drive disconnects, reconnect it before saving. A linked subject needs its folder.

**Add materials** copies originals unchanged to `Prentis/Uploads`. Up to 2,000 files can be included. **Subject folder → Refresh** discovers supported files already on disk. Choose the files to include in place. Use the same action to update a changed file. **Artifacts → Uploads** searches filenames and folders. Earlier local imports may still have saved excerpts. To use the originals, add them as files.

Sending a question gives Antigravity access to the included files and their teacher notes. New uploads may be grouped into folders during that turn. Uploading alone sends nothing. To exclude a file, click the file count in Learn, open its details and choose **Remove source**. Unrelated files in the same directory stay outside the teacher’s workspace. Google may retain or review shared content.

For a large PDF, Prentis prepares temporary page images, navigation hints and overview sheets. Ask about the original topic or page number. The first question can take longer while these are prepared. Large text files are divided into smaller parts. Images may be resized and Office files may be shown as document XML. Keep the original for layout and embedded media. The teacher reads selectively and can miss details. Locked, damaged or unsupported files may be unreadable.

Inside `Prentis`, the teacher can leave optional Markdown reference notes in `Teacher`. You can edit or delete them. Edit `Lessons`, `Artifacts` or `Path.json`, or add a lesson to `Inbox` using the [folder guide](apps/desktop/src-tauri/src/folder-guide.txt). Review changes under **Subject folder → Apply edits**. Leave `Study.json` and `Subject.id` to the app. Anyone with folder access can read the saved conversation, drafts and teacher notes. See the [storage decision](docs/adr/0005-portable-subjects.md).

## Set up your workspace

Prentis opens in **Drafting Room**. Choose **Blueprint** for deep navy or **Paper** for warm ivory in the top bar. Use the layers icon to change the key height. Fresh installations start with Blueprint and raised keys. Upgrading keeps your light or dark preference and key height.

In saved practice, the subject navigation takes you to **Progress**, **Learn**, **Topics** and **Artifacts**. On Progress, switch between **Map** and **List**. Press a key to work on that exercise or select the topic name to see its history and artifacts. Appearance and path view are saved locally, separately from your work.

## Try the Drafting Room

In a personal subject, each activity sits on the drafting canvas as its own card. In a narrow window use **Open workbench** and **Back to chat**.

For the scripted lesson, expand **Operating Systems example** on the home screen. Choose **Try the demo** or **Open saved practice → Start timeline**. Mark step 3 and start typing a question. Try **What is a wait list?** above the composer. Your question stays put. Choose **B · Wait list** in the reply to inspect who is registered at this step.

- Select **C · Signal** in the drawing. The label above your question shows the prefix that will be sent. Remove it with the × or send with Enter. Shift+Enter starts a new line. In this example, a question shares only your message and any attached label with the scripted teacher. Answer and help requests have a separate preview.
- Drag the divider or focus it and use the arrow keys. **Hide workbench** keeps you in the same conversation. **Questions** has its own draft. In a narrow window, use **Open drawing** and **Back to chat**.
- **Redraw** repeats the illustration. **Replay** steps through events and pauses before the signal while you’re predicting. **Text** shows the same values and order.
- In saved practice, **Save reply** opens an editable note. **Make flashcard** pairs the question with the reply. Choose **Save artifact** to keep it in the topic. A temporary label on an unfinished question clears on restart.

## Try the two-day lesson

1. Expand **Operating Systems example** and choose **Open saved practice**. New practice opens on **Progress**. Start the worker timeline, predict what happens and explain why. Preview the answer before submitting. Ask a question or try a hint.
2. Leave a question unfinished or rearrange events. Quit, reopen Prentis and choose **Open saved practice** again. Interrupted feedback waits for an explicit retry.
3. Open **Progress** for the Operating Systems path and suggested next exercise. **Topics** lists the same topics alphabetically. Open **Missed wake-ups** from either view. Use **Replay last attempt** to revisit the checked order or **Answer history** to inspect reasoning, correct it or replay an earlier attempt.
4. Change an event order and choose **Save a copy**. The variation appears under **Artifacts** in that topic. You can also save a worker timeline from **Explore freely**. Replays leave the active exercise and original record intact. Unsaved changes to replay copies are temporary.
5. Open **Event subscriptions** and try **Photo export**. If you solved the first task unaided, wait at least 24 hours for a chance to earn Recall as well. The two built-in topics exercise the same synchronization skill. Select **Explain**, **Solo**, **Apply** or **Recall** on Progress for details.

Saved practice uses SQLite in the app’s local data directory (`~/Library/Application Support/local.prentis.desktop/study.sqlite3` on macOS). Upgrades keep using an existing database in `local.manywise.desktop` or `local.learn.desktop` if there is no Prentis database yet. This keeps drafts, attempts, feedback and PDF attachments together. Use just one saved window at a time. **Try the demo** keeps the original lesson in memory only.

## Find and create materials in the Operating Systems example

In saved practice, **Learn** returns to the active lesson. **Topics** lets you start a short review, ask about an exercise or create an artifact. Try asking for a flashcard in Prentis. The offline teacher offers a topic-specific template that you can edit before saving.

**Artifacts** and each topic separate **Created in Prentis** from **Uploads**. The first section includes notes, flashcards, diagrams and simulations with author labels. Use **Upload** in a topic or choose a topic from the library. Prentis copies an unlocked PDF up to 12 MB or a Markdown or plain text file up to 16,000 characters into local storage. Markdown displays as plain text. Files stay on this Mac.

Search either section by title, topic or note, flashcard and diagram text. PDFs are searchable by metadata only. Filter by type or topic and sort by name, type or date. The scripted teacher can discuss the built-in topic but cannot read a PDF.

## Run from source

Use macOS with Xcode Command Line Tools, Rust 1.93.0, Node 26.9.0 and pnpm 10.34.10. From this directory:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Without global pnpm, substitute `npx --yes pnpm@10.34.10` for `pnpm`. Use `pnpm dev:demo` for temporary practice only, `pnpm check` for types, architecture, Vitest and Rust tests, and `pnpm build` for the local macOS app. Open it with `open apps/desktop/src-tauri/target/release/bundle/macos/Prentis.app`.

## Continuing in a new thread

Start with [AGENTS.md](AGENTS.md) and the [implementation plan](docs/superpowers/plans/2026-12-11-manywise-poc.md#working-map). The offline teaching loop and saved practice are working. The [continuity checks](docs/trials/continuity.md) record what was tested and what still needs a learner trial.

| Area | Where to start |
| --- | --- |
| Course and progress | [Course overview](apps/desktop/src/app/course.ts) and [evidence rules](apps/desktop/src/learning/progress.ts) |
| Teacher and exercises | [Scripted responses](apps/desktop/src/adapters/demo.ts) and [teaching tools](apps/desktop/src/teaching-tools/registry.ts) |
| Desktop and design | [Workspace](apps/desktop/src/ui/Thread.tsx), [drawing guide](ARCHITECTURE.md#adding-a-drawing-to-an-artifact) and [paper stocks](apps/desktop/src/ui/paper-stocks.css) |
| Local data | [Storage contract](apps/desktop/src/contracts/storage.ts) and [SQLite implementation](apps/desktop/src-tauri/src/storage.rs) |

Start live study changes in [StudyRoom](apps/desktop/src/ui/StudyRoom.tsx), [subject contracts](apps/desktop/src/contracts/studio.ts), [math tools](apps/desktop/src/teaching-tools/math.ts), [native preview](apps/desktop/src-tauri/src/subjects.rs) and the [Antigravity adapter](apps/desktop/src-tauri/src/antigravity.rs). [Guidance](apps/desktop/src/app/guidance.ts) connects a revisable path to one main conversation and topic histories. A prerequisite graph, checked generated assessments and cross-thread mastery for these subjects remain open.

## Project notes

- [Idea inbox](docs/ideas.md) · Early product, artifact and agent tool ideas
- [Product and experience](PRODUCT.md) · [Vocabulary](GLOSSARY.md)
- [Architecture](ARCHITECTURE.md) · [Why a thin Tauri host?](docs/adr/0001-thin-native-host.md)
- [Two-day proof of concept](docs/superpowers/specs/2026-12-11-manywise-poc-design.md) · [Implementation plan](docs/superpowers/plans/2026-12-11-manywise-poc.md)
- [Drafting Room design](docs/superpowers/specs/2026-12-12-drafting-room.md) · [Interactive study](docs/design/drafting-room.html#chat) · [Experience review and screenshots](docs/trials/drafting-room.md)

Created in [T3 Code](https://t3.codes).

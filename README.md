<img src="assets/icon.svg" width="64" height="64" alt="">

# Manywise

Manywise is a desktop learning workspace where a teacher responds to your work and remembers what you can do across threads.

**Status: offline macOS proof of concept.** The teacher is scripted. No account, AI provider or course files are needed. There is one built-in Operating Systems subject.

## Set up your workspace

Use the palette icon in the upper right to open **Appearance**. Choose **Iris** (default), **Harbor**, **Carbon**, **Mulberry** or **Linen** and set the key height to **Raised** (default) or **Low**. The sun or moon switches light and dark mode independently. Manywise keeps your existing mode and starts in dark mode on a new install.

In saved practice, expand the sidebar to see the destination names. On **Progress**, switch between **Map** and **List**. Press a key to work on that exercise or select the topic name to see its history and artifacts. Appearance and path view are saved locally, separately from your work.

## Try the two-day lesson

1. Choose **Open saved practice**. New practice opens on **Progress**. Start the worker timeline, predict what happens and explain why. Preview the answer before submitting. Ask a question or try a hint.
2. Leave a question unfinished or rearrange events. Quit, reopen Manywise and choose **Open saved practice** again. Interrupted feedback waits for an explicit retry.
3. Open **Progress** for the Operating Systems path and suggested next exercise. **Topics** lists the same topics alphabetically. Open **Missed wake-ups** from either view. Use **Replay last attempt** to revisit the checked order or **Answer history** to inspect reasoning, correct it or replay an earlier attempt.
4. Change an event order and choose **Save a copy**. The variation appears under **Artifacts** in that topic. You can also save a worker timeline from **Explore freely**. Replays leave the active exercise and original record intact. Unsaved changes to replay copies are temporary.
5. Open **Event subscriptions** and try **Photo export**. If you solved the first task unaided, wait at least 24 hours for a chance to earn Recall as well. The two built-in topics exercise the same synchronization skill. Select **Explain**, **Solo**, **Apply** or **Recall** on Progress for details.

Saved practice uses SQLite in the app’s local data directory (`~/Library/Application Support/local.manywise.desktop/study.sqlite3` on macOS). Upgrades keep using an existing database in `local.learn.desktop` if there is no Manywise database yet. This keeps drafts, attempts, feedback and PDF attachments together. Use just one saved window at a time. **Try the demo** keeps the original lesson in memory only.

## Find and create materials

In saved practice, **Learn** returns to the active lesson. **Topics** lets you start a short review, ask about an exercise or create an artifact. Try asking for a flashcard in Manywise. The offline teacher offers a topic-specific template that you can edit before saving.

**Artifacts** and each topic separate **Created in Manywise** from **Uploads**. The first section includes notes, flashcards, diagrams and simulations with author labels. Use **Upload** in a topic or choose a topic from the library. Manywise copies an unlocked PDF up to 12 MB or a Markdown or plain text file up to 16,000 characters into local storage. Markdown displays as plain text. Files stay on this Mac.

Search either section by title, topic or note, flashcard and diagram text. PDFs are searchable by metadata only. Filter by type or topic and sort by name, type or date. The scripted teacher can discuss the built-in topic but cannot read a PDF.

## Run from source

Use macOS with Xcode Command Line Tools, Rust 1.93.0, Node 26.9.0 and pnpm 10.34.10. From this directory:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Without global pnpm, substitute `npx --yes pnpm@10.34.10` for `pnpm`. Use `pnpm dev:demo` for temporary practice only, `pnpm check` for types, architecture, Vitest and Rust tests, and `pnpm build` for the local macOS app. Open it with `open apps/desktop/src-tauri/target/release/bundle/macos/Manywise.app`.

## Continuing in a new thread

Start with [AGENTS.md](AGENTS.md) and the [implementation plan](docs/superpowers/plans/2026-12-11-manywise-poc.md#working-map). The offline teaching loop and saved practice are working. The [continuity checks](docs/trials/continuity.md) record what was tested and what still needs a learner trial.

| Area | Where to start |
| --- | --- |
| Course and progress | [Course overview](apps/desktop/src/app/course.ts) and [evidence rules](apps/desktop/src/learning/progress.ts) |
| Teacher and exercises | [Scripted responses](apps/desktop/src/adapters/demo.ts) and [teaching tools](apps/desktop/src/teaching-tools/registry.ts) |
| Desktop and design | [Workspace](apps/desktop/src/ui/Thread.tsx), [Keypress reference](docs/design/keypress.png) and [palettes](apps/desktop/src/ui/palettes.css) |
| Local data | [Storage contract](apps/desktop/src/contracts/storage.ts) and [SQLite implementation](apps/desktop/src-tauri/src/storage.rs) |

The next planned offline work is [Task 7](docs/superpowers/plans/2026-12-11-manywise-poc.md#task-7-import-sources-and-let-the-learner-steer). Uploads already work in the library. Extracting passages for citations and building a learner-editable path from them remain open. See the [provider trial](docs/trials/provider.md) before working on live teaching.

## Project notes

- [Idea inbox](docs/ideas.md) · Early product, artifact and agent tool ideas
- [Drafting Room implementation plan](docs/superpowers/plans/2026-12-12-drafting-room.md) · [Design brief](docs/superpowers/specs/2026-12-12-drafting-room.md) · [Interactive chat study](docs/design/drafting-room.html#chat)
- [Product and experience](PRODUCT.md) · [Vocabulary](GLOSSARY.md)
- [Architecture](ARCHITECTURE.md) · [Why a thin Tauri host?](docs/adr/0001-thin-native-host.md)
- [Two-day proof of concept](docs/superpowers/specs/2026-12-11-manywise-poc-design.md) · [Implementation plan](docs/superpowers/plans/2026-12-11-manywise-poc.md)

Created in [T3 Code](https://t3.codes).

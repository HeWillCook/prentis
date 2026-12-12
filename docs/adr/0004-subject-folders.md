---
status: superseded by 0005
---

# Link a private course directory to a subject

See [ADR 5](0005-portable-subjects.md) for current storage and teacher access.

The learner wants an existing collection of course notes and the learning environment to live together. This updates the empty working directory decision in [ADR 2](0002-local-provider-harnesses.md) and the file access and storage decisions in [ADR 3](0003-antigravity-study.md) for linked subjects only.

## Storage and edits

The native picker grants one subject access to a directory. Schema 5 records its location, device, inode and a manifest of generated files. Open descendants relative to directory handles and reject hidden paths, symbolic links, shared file inodes and conflicting subject markers. Restrict document reads to supported types. Review discovery results before indexing. Preserve existing documents in place and copy new in-app originals into Uploads without replacing a collision. Modified originals get new citations on import. Removing a source only drops its index. Disconnecting leaves disk files intact.

SQLite commits a revision before the host publishes the folder files. A disconnected disk must leave Learn usable. Write individual files by atomic rename. Compare hashes before updating editable files and surface external changes on refresh. The TypeScript application validates the reviewed batch and checks that the files and revision still match before applying. Treat all contents as data. Preserve previous work when replacing a worked activity. Ignore file deletions as instructions to erase history. The subject snapshot includes private drafts and work. The folder is a readable working copy, with no independent restore or multi-writer merge support yet. Avoid concurrent edits to the same file.

## Organizing a new collection

Require a linked folder before accepting in-app uploads. Copy original bytes first. If indexing fails or is interrupted, the copy remains available for a refresh. Include blank pages as gaps, exclude them from citations, and label image-only documents as filename-only references.

**Organize & plan** requests one library turn with a fixed setup question. The teacher proposes a plan and activity and assigns numbered documents to single-component folder names. The normal chat path cannot move files. The native host issues a single-use ticket bound to the subject, revision and exact groups returned by the CLI. Validate all indices and only move unchanged app-created originals directly under Uploads. Use handle-relative exclusive renames, suffix collisions and keep citation IDs. Preserve external files in place. Update source locations in a single SQLite transaction and attempt reverse renames on failure. An interruption between disk and database changes may require a folder refresh. Losing the binding also loses permission to rearrange previously copied files.

## Provider scope

A normal turn keeps the file tools disabled. A separate per-turn permission lets the official CLI read a temporary library generated from the approved subject revision. Include indexed text, lesson messages and activity titles. Exclude original bytes, raw paths, other drafts, work records, tool answer keys, local configuration and unimported files. A library can contain private content repeated in prior messages. Never infer permission from linking a folder or selecting a citation. Keep library replies out of subsequent recent-turn context unless permission is renewed. The ordinary approved question, path and visible step still apply.

Use the signed CLI's session-only request-review setting, explicit library read and single output file write rules, and the macOS process sandbox. Deny commands, URL tools and MCP. Keep AI credit fallback disabled. Accept only a completed turn. Validate its lesson data through the existing parser and keep path proposals subject to learner approval. Discard the temporary workspace after the turn. The CLI still owns its account, logs and service connection. This adds local disk and startup cost proportional to the indexed text. Having the files available does not guarantee the teacher read every page.

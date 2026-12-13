---
status: accepted
---

# Open a subject from its files

This replaces the storage, extraction and access choices in [ADR 4](0004-subject-folders.md) for personal study. The learner wants the folder to travel independently of the app and the teacher to decide when to read a document.

## Files and ownership

A new subject starts in a private directory chosen in the native picker. The parent can contain an existing course collection. Under Prentis (or legacy Manywise), Study.json is the versioned record of the subject, including private work, relative references and the conversation. Subject.id identifies the subject. The host uses atomic replacement and checks the previous snapshot hash. Path.json, Lessons and Artifacts are editable views. Inbox accepts new lessons. The existing portable schemas and edit review still apply. Opening the subject on another Mac needs the whole directory. A new shortcut can be built from the files alone.

Local SQLite stores shortcuts, revision tokens and a manifest of files this installation published. It still supports legacy subjects, their old passages and the separate OS example. A linked subject needs the disk to save. A missing, malformed or unexpectedly changed snapshot must stop a save. Keep the draft open and retry after restoring the disk. Open folder explicitly rebinds a shortcut to the chosen copy after schema validation. It rechecks identity and snapshot hash and refreshes inode stamps for copies retaining size and modification time. Edits to several files are not one filesystem transaction. Avoid simultaneous writers. Reopen the folder to recover from a stale shortcut after interruption.

## Raw materials

The host copies uploaded bytes unchanged into Uploads. Selection in Subject folder references existing files in place. Adding a file stores an ID, name, relative path, size and stamp. No new extraction, OCR, page limit or full-text index. The format allowlist prevents accidental inclusion of programs and hidden configuration. Search matches names and paths. Changes require a fresh selection and receive new IDs so prior references cannot silently pick up a replacement. A failed batch may leave copies in Uploads. Refresh to select them. Only unchanged copies this installation made can be filed automatically. A moved course preserves the existing layout, but a new installation cannot establish the provenance of pending moves.

## Teacher boundary

Adding a file to a subject makes it available on each learner-initiated turn, including the first message after reopening. This replaces the previous per-turn and session switches. The composer shows the provider and file count. Removing a source revokes future access to the file and its notes. Prior messages may retain information from a removed source. New or changed Finder files require explicit addition. Uploads, file previews and navigation alone never contact Google.

The host rechecks the saved revision, source versions and note stamps before sending and before accepting a reply. [ADR 6](0006-conversation-continuity.md) permits a newer revision with the exact same approved context and keeps the isolated workspace for the conversation. The prompt includes counts and up to twelve sample names. An isolated library lists registered originals or reading copies and associated notes. Missing or changed files are marked unavailable. Other sources, old lesson transcripts, drafts and saved answers remain outside the library. The visible proposal stays available after reopening so the learner can revise it. Its unrevealed activity answers stay private. The current question, accepted path, visible step, selected legacy excerpts and up to three turns from this visit can accompany a message. The signed CLI, process sandbox, no-command rule, cancellation and one-use ticket remain in force.

The same turn can file pending uploaded copies. The host derives eligibility from its local manifest. The teacher answers the learner’s draft and may return validated groups alongside the lesson. Only unchanged eligible uploads can move. The original names, reference IDs and folder collision rules from ADR 4 apply. A filing failure preserves the answer.

## Temporary reading copies

Adapt files at the provider boundary, after a message is sent. Documents remain opaque during upload. macOS PDFKit renders PDFs over 12 pages or 1,000,000 bytes to numbered images under 1,000,000 bytes each. Navigation uses brief page hints and 12-page contact sheets for scans. There is no OCR or durable text index. ImageIO can resize large images. UTF-8 files use chunks of up to 32,000 bytes. Supported Office archives expose selected XML parts with bounded decompression. Never unpack arbitrary paths or execute embedded content. When conversion fails the original may be offered directly.

This costs temporary disk space and first-turn latency. Reuse completed views in a local temporary cache capped at 768 MiB, keyed by file identity and change metadata. Stage independent copies for the CLI, using APFS clones where available. Larger views can still be prepared without caching. The model can skip pages or miss fine annotations. Office layout, embedded media and animation frames may be lost in the reading view. Originals stay unchanged in the subject folder.

The teacher may return a short reference note for an available file number. The host maps it to Teacher/<source ID>.md. These notes are ordinary unencrypted files outside the lesson stream. They can contain source content and are available to the provider when the learner messages the teacher again. They are untrusted, editable and removable. Existing notes are never overwritten. Notes are study aids and cannot assign mastery. A provider may skip sources or fail to interpret a format. The app cannot promise that every page has been read.

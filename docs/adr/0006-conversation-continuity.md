---
status: accepted
---

# Keep a teacher conversation open while practice continues

The learner wants to keep working during a reply and preserve context across questions. This updates the per-turn process lifetime in ADRs 2 through 5. The saved subject remains authoritative.

## Conversation lifetime

Use one streaming JSON connection to the signed headless CLI per active subject conversation. The native host keeps the two most recently used processes in memory to bound workspace and memory costs. One request can run at a time. A user event authorizes one result. Recheck the binary, login and quota on every send. Keep credit fallback off. Match the subject, active thread, installation, Google login status fingerprint, model, folder, selected excerpts and registered file versions before reusing a process. Never import a session ID or open history from another CLI. The sandbox remains unchanged.

Reuse the isolated reading view while the library matches. Clear the previous output file before every request. Rebuild the view after filing or adding notes. A verified rename preserves the identity of the registered file. Stop during generation, a failed stream, a change in scope, eviction or quitting ends the live context. Dispose of the process group and temporary directory. A fresh process receives only the approved local projection. The live conversation can remember earlier exchanges without replaying recent chat in each request. Google may retain data independently.

## During a reply

Capture the submitted question, step and history boundary. Save a separate follow-up draft locally. Steer cancels the outstanding generation, waits for the adapter to release the previous request and sends the original question plus the new direction against the current step. Both messages may consume quota. Never retry a failed send automatically.

The native host compares the approved projection at each check. A new revision is acceptable only when the subject, thread and projected data still match. Never hold a database transaction across an inference. Keep one writer per open subject. When the teacher finishes, merge the reply into the latest work without taking focus or replacing an activity the learner changed. Filing still requires a single-use ticket and unchanged ordered sources. Keep the originating room alive until it saves, even if the learner opens another subject.

---
status: accepted
---

# Keep the learning application independent of Tauri

Manywise needs native access to private local data but should not require a desktop build to test a teaching decision or add a tool. Use Tauri 2 with a thin Rust host for privileged operations and a portable TypeScript application for learning, interaction, and teacher orchestration. This keeps the most frequently changed behavior in one language and leaves a future tablet client free to reuse it.

## Considered options

- Electron would give us a consistent bundled browser but would not remove the need for a privilege boundary. We prefer to try the system webview first.
- A Rust learning engine would put ordinary lesson changes across a language boundary before we have measured a need for it.

## Consequences

Maintain and test a small cross-language contract. Measure the actual workbench on target hardware; reconsider the host if webview limitations block accessibility, isolation, or responsiveness after profiling. Move a specific bottleneck behind a port before considering a rewrite.

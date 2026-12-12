export const cases = [
  ['legal', { 'app/index.ts': 'export * from "@/learning"', 'learning/index.ts': 'import "../contracts"' }, []],
  ['learning to UI', { 'learning/index.ts': 'import "../ui"' }, ['edge']],
  ['aliased native access', { 'ui/index.ts': 'export * from "@/adapters"' }, ['edge']],
  ['private file', { 'app/index.ts': 'import "../learning/internal"' }, ['private']],
  ['re-export loop', { 'learning/index.ts': 'export * from "./internal"', 'learning/internal.ts': 'export * from "./index"' }, ['cycle']],
  ['wrong adapter', { 'adapters/index.ts': 'import "@tauri-apps/api/core"' }, ['tauri']],
  ['framework', { 'agent/index.ts': 'import("react")' }, ['external']],
  ['node', { 'contracts/index.ts': 'export * from "node:fs"' }, ['external']],
  ['browser', { 'workbench/index.ts': 'window.alert(document.title)' }, ['global']],
  ['clock', { 'agent/index.ts': 'Date.now(); Math.random()' }, ['global']],
]

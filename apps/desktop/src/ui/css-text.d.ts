// StudyRoomAccess.test.tsx reads the stylesheets as text, because jsdom applies no CSS and a
// text-level guard is the honest option there. The app compiles against browser types, so
// only the one Node read that test needs is declared, not all of @types/node.
declare module 'node:fs' {
  export function readFileSync(path: URL, encoding: 'utf8'): string
}

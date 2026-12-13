import {
  BookOpen,
  File,
  FileCode2,
  FileImage,
  FileJson2,
  FileSpreadsheet,
  FileText,
  FileType2,
  GitBranch,
  Layers,
  LineChart,
  ListChecks,
  Presentation,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react'
import type { Activity } from '../contracts'

export type FileKind = 'pdf' | 'image' | 'doc' | 'slides' | 'sheet' | 'code' | 'ipynb' | 'text'

export function fileExtension(name: string) {
  const dot = name.lastIndexOf('.')
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : ''
}

export function fileDescriptor(name: string): {
  kind: FileKind
  tag: string
  Icon: typeof File
} {
  const ext = fileExtension(name)
  if (ext === 'pdf') return { kind: 'pdf', tag: 'PDF', Icon: FileText }
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic'].includes(ext))
    return { kind: 'image', tag: ext === 'jpeg' ? 'JPG' : ext.toUpperCase(), Icon: FileImage }
  if (['csv', 'tsv', 'xlsx'].includes(ext))
    return { kind: 'sheet', tag: ext.toUpperCase(), Icon: FileSpreadsheet }
  if (ext === 'pptx') return { kind: 'slides', tag: 'PPTX', Icon: Presentation }
  if (ext === 'docx') return { kind: 'doc', tag: 'DOCX', Icon: FileType2 }
  if (['ipynb', 'json'].includes(ext))
    return { kind: 'ipynb', tag: ext === 'ipynb' ? 'NB' : 'JSON', Icon: FileJson2 }
  if (['md', 'markdown', 'tex'].includes(ext))
    return { kind: 'code', tag: ext === 'markdown' ? 'MD' : ext.toUpperCase(), Icon: FileCode2 }
  if (['txt', 'rtf'].includes(ext)) return { kind: 'text', tag: ext.toUpperCase(), Icon: FileText }
  return { kind: 'text', tag: ext ? ext.slice(0, 4).toUpperCase() : 'FILE', Icon: File }
}

export function formatFileSize(size: number) {
  if (size < 1000) return size + ' B'
  if (size < 1e6) return Math.ceil(size / 1000) + ' KB'
  return (size / 1e6).toFixed(1) + ' MB'
}

export function folderLabel(path?: string) {
  if (!path) return 'Saved text'
  const parts = path.split('/')
  if (parts.length <= 1) return 'Subject folder'
  const dirs = parts.slice(0, -1)
  if ((dirs[0] === 'Prentis' || dirs[0] === 'Manywise') && dirs[1] === 'Uploads') {
    return dirs.length > 2 ? dirs.slice(2).join(' / ') : 'Uploads'
  }
  return dirs.join(' / ')
}

export function FileBadge({ name, compact }: { name: string; compact?: boolean }) {
  const { kind, tag, Icon } = fileDescriptor(name)
  return (
    <span className={'file-badge ' + kind + (compact ? ' compact' : '')} aria-hidden="true" title={tag}>
      <Icon />
      <span className="file-ext">{tag}</span>
    </span>
  )
}

export function ActivityBadge({ kind }: { kind: Activity['kind'] }) {
  const Icon =
    kind === 'steps'
      ? ListChecks
      : kind === 'quiz'
        ? Sparkles
        : kind === 'canvas'
          ? SlidersHorizontal
          : kind === 'plot' || kind === 'ode'
            ? LineChart
            : kind === 'diagram'
              ? GitBranch
              : kind === 'cards'
                ? Layers
                : BookOpen
  return (
    <span className={'file-badge activity-' + kind} aria-hidden="true">
      <Icon />
    </span>
  )
}

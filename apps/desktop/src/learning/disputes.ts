import type { EvidenceRecord, KeyDispute } from '../contracts'

// A teacher-written key can be wrong, so the learner can put a task's evidence on hold.
// While a dispute is open none of that task's records count, so a level can drop. Once the
// key is corrected, records made at or before the correction are superseded; a standing key
// counts them again. Records are otherwise returned untouched, in the same order.
export function effectiveEvidence(
  records: readonly EvidenceRecord[],
  disputes: readonly KeyDispute[] | undefined,
): EvidenceRecord[] {
  if (!disputes?.length) return records.slice()
  const open = new Set<string>()
  const corrected = new Map<string, number>()
  for (const dispute of disputes) {
    if (!dispute.resolution) {
      open.add(dispute.task)
      continue
    }
    if (dispute.resolution.outcome !== 'key-corrected') continue
    corrected.set(dispute.task, Math.max(corrected.get(dispute.task) ?? -1, dispute.resolution.at))
  }
  return records.filter((record) => {
    if (open.has(record.task)) return false
    const cutoff = corrected.get(record.task)
    return cutoff === undefined || record.at > cutoff
  })
}

export type HandoffReason = 'ungrounded' | 'low_evidence' | 'service_unavailable'
export type EscalationSettings = { autoEscalate?: boolean; escalationThreshold?: number; confidenceThreshold?: number }
export type Evidence = { grounded: boolean; confidence?: number; unavailable?: boolean }

// Atlas vector-search similarity is a ranking signal, not calibrated confidence.
export function evidenceScore(scores: readonly number[]): number {
  if (!scores.length || scores.some(s => !Number.isFinite(s))) return 0
  return Math.round(scores.reduce((sum, s) => sum + Math.min(1, Math.max(0, s)), 0) / scores.length * 100)
}

export function decideHandoff(evidence: Evidence, config?: EscalationSettings | null): HandoffReason | null {
  if (config?.autoEscalate === false) return null
  if (evidence.unavailable) return 'service_unavailable'
  if (!evidence.grounded) return 'ungrounded'
  if ((evidence.confidence ?? 0) < (config?.escalationThreshold ?? 70)) return 'low_evidence'
  return null
}

export const HANDOFF_MESSAGE = 'I am routing this conversation to the human support queue for review.'
export const SERVICE_UNAVAILABLE_MESSAGE = 'The assistant is temporarily unavailable. Please try again later.'

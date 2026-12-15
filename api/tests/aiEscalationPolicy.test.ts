import { describe, expect, it } from 'vitest'
import { decideHandoff, evidenceScore } from '../src/services/aiEscalationPolicy.js'

describe('AI escalation policy', () => {
  it('calculates a bounded evidence score', () => {
    expect(evidenceScore([0.8, 0.6])).toBe(70)
    expect(evidenceScore([2, -1])).toBe(50)
    expect(evidenceScore([NaN])).toBe(0)
    expect(evidenceScore([])).toBe(0)
  })
  it('routes unsupported questions with default settings', () => {
    expect(decideHandoff({ grounded: false, confidence: 0 })).toBe('ungrounded')
  })
  it('routes low evidence but accepts equality at threshold', () => {
    expect(decideHandoff({ grounded: true, confidence: 69 })).toBe('low_evidence')
    expect(decideHandoff({ grounded: true, confidence: 70 })).toBeNull()
  })
  it('uses configured thresholds', () => {
    expect(decideHandoff({ grounded: true, confidence: 89 }, { escalationThreshold: 90 })).toBe('low_evidence')
    expect(decideHandoff({ grounded: true, confidence: 0 }, { escalationThreshold: 0 })).toBeNull()
  })
  it('routes generation failure', () => {
    expect(decideHandoff({ grounded: false, unavailable: true })).toBe('service_unavailable')
  })
  it('respects disabled automatic handoff', () => {
    expect(decideHandoff({ grounded: false }, { autoEscalate: false })).toBeNull()
    expect(decideHandoff({ grounded: false, unavailable: true }, { autoEscalate: false })).toBeNull()
  })
})

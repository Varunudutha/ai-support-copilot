import { describe, expect, it } from 'vitest'
import { isValidTimezone, notificationPreferencesPatch } from '../src/services/settingsValidation.js'

describe('workspace settings validation', () => {
  it('accepts supported boolean notification fields', () => {
    expect(notificationPreferencesPatch.parse({ emailNewConversation: false, pushNewConversation: true })).toEqual({ emailNewConversation: false, pushNewConversation: true })
  })
  it('rejects string booleans, non-object bodies and unknown keys', () => {
    for (const value of [{ emailNewConversation: 'false' }, null, [], { isAdmin: true }]) {
      expect(notificationPreferencesPatch.safeParse(value).success).toBe(false)
    }
  })
  it('validates IANA timezones', () => {
    expect(isValidTimezone('Asia/Kolkata')).toBe(true)
    expect(isValidTimezone('UTC')).toBe(true)
    expect(isValidTimezone('Not/A_Timezone')).toBe(false)
  })
})

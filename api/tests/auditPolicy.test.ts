import { describe,it,expect } from 'vitest'
import { auditTarget,auditOutcome } from '../src/services/auditPolicy.js'
const w='a'.repeat(24), id='b'.repeat(24), base=`/api/workspaces/${w}`
describe('audit policy',()=>{
  it('records known authenticated mutation metadata',()=>expect(auditTarget('PATCH',`${base}/tickets/${id}`,w)).toEqual({area:'tickets',operation:'patch.tickets',resourceId:id}))
  it('does not store query values or unknown segments',()=>expect(auditTarget('POST',`${base}/settings/webhooks/${id}/test/sensitive?secret=private`,w)).toEqual({area:'settings',operation:'post.settings.webhooks.test',resourceId:id}))
  it('ignores read requests and internal monitoring routes',()=>{expect(auditTarget('GET',`${base}/tickets`,w)).toBeNull();expect(auditTarget('PATCH',`${base}/operations/audit`,w)).toBeNull()})
  it('ignores public widget and different workspace paths',()=>{expect(auditTarget('POST',`${base}/widget/conversations`,w)).toBeNull();expect(auditTarget('POST',`${base}/tickets`,id)).toBeNull()})
  it('ignores preview and personal notification preference requests',()=>{expect(auditTarget('POST',`${base}/knowledge-documents/answer`,w)).toBeNull();expect(auditTarget('PATCH',`${base}/settings/notification-preferences`,w)).toBeNull()})
  it('classifies actual HTTP response outcomes',()=>{expect(auditOutcome(201)).toBe('success');expect(auditOutcome(204)).toBe('success');expect(auditOutcome(403)).toBe('denied');expect(auditOutcome(429)).toBe('denied');expect(auditOutcome(400)).toBe('failed');expect(auditOutcome(500)).toBe('failed')})
})

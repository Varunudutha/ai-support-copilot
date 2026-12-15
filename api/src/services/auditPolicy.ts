export const auditAreas = ['conversations', 'tickets', 'customers', 'team', 'knowledge-documents', 'ai-config', 'widget-config', 'settings'] as const
export type AuditArea = typeof auditAreas[number]
export const auditOutcomes = ['success', 'denied', 'failed'] as const
export type AuditOutcome = typeof auditOutcomes[number]
const areas = new Set<string>(auditAreas)
const verbs = new Set(['POST','PATCH','PUT','DELETE'])
const actions = new Set(['messages','process','answer','from-conversation','convert','rotate-secret','test','webhooks','integrations','email-templates','notification-preferences','members','suspend','reactivate','embed','settings'])
const idPattern = /^[a-f0-9]{24}$/i
export function auditTarget(method: string, url: string, workspaceId: string) {
  // Never persist the original URL, query, body, headers, or arbitrary path components.
  if (!verbs.has(method)) return null
  const parts = url.split('?')[0].split('/').filter(Boolean)
  if (parts.length < 4 || parts[0].toLowerCase() !== 'api' || parts[1].toLowerCase() !== 'workspaces' || parts[2].toLowerCase() !== workspaceId.toLowerCase()) return null
  const area = parts[3].toLowerCase()
  if (!areas.has(area)) return null
  // Test-assistant and personal notification changes are not administrative audit events.
  if (parts.slice(4).some(p => ['answer','notification-preferences'].includes(p.toLowerCase()))) return null
  const action = parts.slice(4).map(p => p.toLowerCase()).filter(p => actions.has(p)).slice(0,3).join('.')
  const resourceId = parts.slice(4).find(p => idPattern.test(p))?.toLowerCase() ?? null
  return { area: area as AuditArea, operation: `${method.toLowerCase()}.${area}${action ? `.${action}` : ''}`, resourceId }
}
export function auditOutcome(status: number): AuditOutcome {
  if (status >= 200 && status < 300) return 'success'
  if ([401,403,429].includes(status)) return 'denied'
  return 'failed'
}

import { Membership } from '../models/Membership.js'
import { User } from '../models/User.js'
import { WorkspaceSettings, UserNotificationPreference } from '../models/Settings.js'
import { Notification } from '../models/Notification.js'
import { allowsNotification, isNotificationRecipient, notificationLabel, type NotificationKind } from './notificationPolicy.js'

// Best-effort, post-commit delivery. Never send message text or customer PII.
export async function publishNotification(workspaceId: string, kind: NotificationKind, entityId: string, version: string, assignee: string | null = null): Promise<void> {
  try {
    const [settings, members] = await Promise.all([
      WorkspaceSettings.findOne({ workspaceId }).lean(),
      Membership.find({ workspaceId, status: 'active', role: { $in: ['owner','admin','agent'] } }).select('userId role').lean(),
    ])
    if (!allowsNotification(kind, settings, null)) return
    const eligible = members.filter(m => isNotificationRecipient(kind,m.role,String(m.userId),assignee))
    if (!eligible.length) return
    const ids = eligible.map(m => m.userId)
    const [users, prefs] = await Promise.all([
      User.find({ _id: { $in: ids }, status: 'active' }).select('_id').lean(),
      UserNotificationPreference.find({ workspaceId, userId: { $in: ids } }).lean(),
    ])
    const preferenceMap = new Map(prefs.map(p => [String(p.userId), p]))
    const now = new Date()
    const expiresAt = new Date(now.getTime() + 30 * 86400000)
    const eventKey = `${kind}:${entityId}:${version}`
    // Stable upsert key makes repeated emission of the same event harmless.
    const results = await Promise.allSettled(users.filter(u => allowsNotification(kind,settings,preferenceMap.get(String(u._id)))).map(u => Notification.updateOne(
      { workspaceId, userId: u._id, eventKey },
      { $setOnInsert: { workspaceId, userId: u._id, eventKey, kind, entityId, title: notificationLabel(kind), readAt: null, expiresAt, createdAt: now, updatedAt: now } },
      { upsert: true, timestamps: false, setDefaultsOnInsert: false },
    )))
    if (results.some(r => r.status === 'rejected')) console.error('Notification delivery partially failed', kind)
  } catch { console.error('Notification delivery failed', kind) }
}

import { randomUUID } from 'node:crypto'
import type { Types } from 'mongoose'
import { env } from '../config/env.js'
import { WebhookEndpoint, WebhookDeliveryLog } from '../models/Settings.js'
import { Workspace } from '../models/Workspace.js'
import { deliverWebhook } from './webhookTransport.js'
import { retryWebhook, type WebhookEvent } from './webhookSecurity.js'

export async function enqueueWebhook(workspaceId: string, endpoint: { _id: Types.ObjectId; url?: string | null; maxDeliveryAttempts?: number | null; retryIntervalMinutes?: number | null }, event: WebhookEvent | 'webhook.test', data: Record<string, string>) {
  if (!endpoint.url) throw new Error('Missing webhook destination')
  return WebhookDeliveryLog.create({ workspaceId, webhookId: endpoint._id, event, payload: { event, timestamp: new Date().toISOString(), workspaceId, data }, targetUrl: endpoint.url, attempt: 0, status: 'pending', nextAttemptAt: new Date(), maxAttempts: endpoint.maxDeliveryAttempts ?? 3, retryMinutes: endpoint.retryIntervalMinutes ?? 5 })
}

// Best effort enqueue after the business mutation has been committed. No message
// content, customer email, transcript, credentials or signing secret is included.
export async function publishWebhook(workspaceId: string, event: WebhookEvent, data: Record<string, string>): Promise<void> {
  if (!env.WEBHOOK_DELIVERY_ENABLED) return
  try {
    const endpoints = await WebhookEndpoint.find({ workspaceId, isActive: true, events: event }).select('url maxDeliveryAttempts retryIntervalMinutes').limit(50).lean()
    const results = await Promise.allSettled(endpoints.map(endpoint => enqueueWebhook(workspaceId, endpoint, event, data)))
    if (results.some(result => result.status === 'rejected')) console.error('Webhook enqueue partially failed', event)
  } catch { console.error('Webhook enqueue failed', event) }
}

async function processOne(): Promise<void> {
  const now = new Date()
  const claimId = randomUUID()
  const job = await WebhookDeliveryLog.findOneAndUpdate({ $or: [
    { status: { $in: ['pending', 'retrying'] }, nextAttemptAt: { $lte: now } },
    { status: 'processing', leaseUntil: { $lte: now } },
  ] }, { $set: { status: 'processing', claimId, leaseUntil: new Date(now.getTime() + 60000) }, $inc: { attempt: 1 } }, { sort: { nextAttemptAt: 1, _id: 1 }, new: true }).select('+targetUrl').lean()
  if (!job) return
  const started = Date.now()
  let result = { status: 0, error: 'Endpoint no longer available', permanent: true as boolean | undefined }
  const endpoint = await WebhookEndpoint.findOne({ _id: job.webhookId, workspaceId: job.workspaceId, isActive: true }).select('+secret').lean()
  const active = await Workspace.exists({ _id: job.workspaceId, status: 'active' })
  if (job.attempt > job.maxAttempts) result = { status: 0, error: 'Attempt limit reached', permanent: true }
  else if (endpoint && active && endpoint.url && endpoint.url === job.targetUrl && endpoint.secret && (job.event === 'webhook.test' || endpoint.events.some(event => event === job.event))) {
    const outcome = await deliverWebhook(endpoint.url, endpoint.secret, String(job._id), job.event, JSON.stringify({ id: String(job._id), ...job.payload }))
    result = { ...outcome, permanent: outcome.permanent }
  }
  const success = result.status >= 200 && result.status < 300
  const retry = !success && !result.permanent && retryWebhook(result.status) && job.attempt < job.maxAttempts
  const finished = new Date()
  const status = success ? 'success' : retry ? 'retrying' : 'failed'
  const updated = await WebhookDeliveryLog.updateOne({ _id: job._id, claimId, status: 'processing' }, { $set: {
    status, responseStatus: result.status, responseTimeMs: Date.now() - started, error: result.error,
    nextAttemptAt: retry ? new Date(finished.getTime() + job.retryMinutes * 60000) : null,
    completedAt: retry ? null : finished, leaseUntil: null, claimId: null,
  } })
  if (updated.modifiedCount && endpoint) await WebhookEndpoint.updateOne({ _id: endpoint._id, workspaceId: job.workspaceId }, { $set: { lastDeliveryAt: finished, lastDeliveryStatus: success ? 'success' : retry ? 'pending' : 'failed', lastDeliveryError: result.error }, $inc: { deliveryAttempts: 1 } })
}

export function startWebhookWorker(): () => void {
  if (!env.WEBHOOK_DELIVERY_ENABLED) return () => undefined
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try { await processOne() } catch { console.error('Webhook worker operation failed') } finally { running = false }
  }
  const timer = setInterval(() => { void tick() }, 3000)
  timer.unref()
  return () => clearInterval(timer)
}

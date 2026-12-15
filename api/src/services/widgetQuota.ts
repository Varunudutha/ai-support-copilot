import { createHmac } from 'node:crypto'
import { env } from '../config/env.js'
import { WidgetRateBucket } from '../models/WidgetRateBucket.js'
import { AppError } from '../utils/appError.js'

// Fixed-window counters shared across API instances. Unique _id makes the cap atomic.
export async function consumeWidgetQuota(workspaceId: string, scope: string, identity: string, windowMs: number, limit: number) {
  const window = Math.floor(Date.now() / windowMs)
  const key = createHmac('sha256', env.JWT_ACCESS_SECRET).update(JSON.stringify(['widget-quota', workspaceId, scope, identity, window])).digest('hex')
  try {
    const result = await WidgetRateBucket.updateOne({ _id: key, count: { $lt: limit } }, {
      $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((window + 2) * windowMs) },
    }, { upsert: true, setDefaultsOnInsert: false })
    if (result.modifiedCount || result.upsertedCount) return
  } catch (error) {
    if (typeof error !== 'object' || error === null || !('code' in error) || error.code !== 11000) throw error
    // A concurrent first insertion may win. Retry without upsert; a full bucket cannot match.
    const result = await WidgetRateBucket.updateOne({ _id: key, count: { $lt: limit } }, { $inc: { count: 1 } })
    if (result.modifiedCount) return
  }
  throw new AppError('Too many requests. Please try again later.', 429, 'WIDGET_RATE_LIMITED')
}

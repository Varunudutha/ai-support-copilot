import type { Request } from 'express'
import mongoose from 'mongoose'
import { z } from 'zod'
import { env } from '../config/env.js'
import { AuditEvent } from '../models/AuditEvent.js'
import { WebhookDeliveryLog } from '../models/Settings.js'
import { auditAreas, auditOutcomes } from '../services/auditPolicy.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { AppError } from '../utils/appError.js'
function workspaceId(request: Request) {
  if (!request.workspace || !request.authUser) throw new AppError('Workspace access required', 403)
  return new mongoose.Types.ObjectId(request.workspace.id)
}
const querySchema = z.object({ page: z.coerce.number().int().min(1).max(1000).default(1), limit: z.coerce.number().int().min(1).max(50).default(20), area: z.enum(auditAreas).optional(), outcome: z.enum(auditOutcomes).optional(), days: z.coerce.number().int().min(1).max(90).default(7) })
export const listAuditEvents = asyncHandler(async (request,response) => {
  const id = workspaceId(request), q = querySchema.parse(request.query)
  const filter = { workspaceId: id, createdAt: { $gte: new Date(Date.now()-q.days*86400000) }, ...(q.area ? {area:q.area} : {}), ...(q.outcome ? {outcome:q.outcome} : {}) }
  const [events,total] = await Promise.all([
    AuditEvent.find(filter).select('actorId actorRole area operation resourceId statusCode outcome durationMs createdAt').sort({createdAt:-1,_id:-1}).skip((q.page-1)*q.limit).limit(q.limit).lean(),
    AuditEvent.countDocuments(filter),
  ])
  response.json({events,total,page:q.page,pages:Math.max(1,Math.ceil(total/q.limit))})
})
type Probe = { status: 'reachable' | 'unavailable'; latencyMs: number }
async function probe(base: string, path: string): Promise<Probe> {
  const started=Date.now()
  try {
    // Fixed internal service URLs configured by deployment operators, never by request input.
    const r=await fetch(new URL(path,base),{signal:AbortSignal.timeout(3000),redirect:'error'})
    if(r.body) void r.body.cancel().catch(()=>undefined)
    return {status:r.ok?'reachable':'unavailable',latencyMs:Date.now()-started}
  } catch { return {status:'unavailable',latencyMs:Date.now()-started} }
}
export const getOperationsHealth = asyncHandler(async (request,response) => {
  const id=workspaceId(request)
  const since=new Date(Date.now()-86400000)
  const [embedding,ollama,activity,delivery]=await Promise.all([
    probe(env.AI_SERVICE_URL,'/health'),probe(env.OLLAMA_BASE_URL,'/api/tags'),
    AuditEvent.aggregate<{_id:string;count:number}>([{$match:{workspaceId:id,createdAt:{$gte:since}}},{$group:{_id:'$outcome',count:{$sum:1}}}]),
    WebhookDeliveryLog.aggregate<{_id:string;count:number}>([{$match:{workspaceId:id,createdAt:{$gte:since}}},{$group:{_id:'$status',count:{$sum:1}}}]),
  ])
  response.json({checkedAt:new Date().toISOString(),api:'reachable',database:mongoose.connection.readyState===1?'connected':'disconnected',embedding,ollama,webhookDeliveryEnabled:env.WEBHOOK_DELIVERY_ENABLED,publicWidgetEnabled:env.PUBLIC_WIDGET_ENABLED,
    activity24h:Object.fromEntries(activity.map(row=>[row._id,row.count])),webhookJobsCreated24h:Object.fromEntries(delivery.map(row=>[row._id,row.count]))})
})

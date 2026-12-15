import { Router, type Request } from 'express'
import { z } from 'zod'
import { Notification } from '../models/Notification.js'
import { requireAuth } from '../middleware/requireAuth.js'
import { requireWorkspaceAccess } from '../middleware/workspaceAccess.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { AppError } from '../utils/appError.js'
const router = Router({ mergeParams: true })
router.use(requireAuth, requireWorkspaceAccess)
function scope(request: Request) {
  if (!request.workspace || !request.authUser) throw new AppError('Workspace access required', 403)
  return { workspaceId: request.workspace.id, userId: request.authUser.id, expiresAt: { $gt: new Date() } }
}
router.get('/', asyncHandler(async (request,response) => {
  const snapshotAt = new Date().toISOString()
  const filter = scope(request)
  const { page, limit } = z.object({ page: z.coerce.number().int().min(1).max(1000).default(1), limit: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
  const [notifications, unread, total] = await Promise.all([
    Notification.find(filter).select('_id kind entityId title readAt createdAt').sort({createdAt:-1,_id:-1}).skip((page-1)*limit).limit(limit).lean(),
    Notification.countDocuments({...filter,readAt:null}), Notification.countDocuments(filter),
  ])
  response.set('Cache-Control','no-store').json({notifications,unread,total,page,pages:Math.max(1,Math.ceil(total/limit)),snapshotAt})
}))
router.patch('/read-all', asyncHandler(async (request,response) => {
  const { before } = z.object({before:z.string().datetime()}).strict().parse(request.body)
  const cutoff = new Date(Math.min(Date.parse(before), Date.now()))
  const result = await Notification.updateMany({...scope(request),readAt:null,createdAt:{$lte:cutoff}},{$set:{readAt:new Date()}})
  response.json({modified:result.modifiedCount})
}))
router.patch('/:notificationId/read', asyncHandler(async (request,response) => {
  const id = z.string().regex(/^[a-fA-F0-9]{24}$/).parse(request.params.notificationId)
  const filter = {...scope(request),_id:id}
  const item = await Notification.findOne(filter).select('readAt').lean()
  if (!item) throw new AppError('Notification not found',404)
  await Notification.updateOne({...filter,readAt:null},{$set:{readAt:new Date()}})
  response.json({read:true})
}))
export default router

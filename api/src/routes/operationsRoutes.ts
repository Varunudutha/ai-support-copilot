import { Router } from 'express'
import { requireAuth } from '../middleware/requireAuth.js'
import { requireWorkspaceAccess, requireWorkspaceRoles } from '../middleware/workspaceAccess.js'
import { listAuditEvents, getOperationsHealth } from '../controllers/operationsController.js'
const router=Router({mergeParams:true})
router.use(requireAuth,requireWorkspaceAccess,requireWorkspaceRoles('owner','admin'))
router.get('/audit',listAuditEvents)
router.get('/health',getOperationsHealth)
export default router

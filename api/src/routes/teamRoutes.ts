import { Router } from 'express'
import { addTeamMember, listTeam, updateTeamMember } from '../controllers/teamController.js'
import { requireAuth } from '../middleware/requireAuth.js'
import { requireWorkspaceAccess, requireWorkspaceRoles } from '../middleware/workspaceAccess.js'

const router = Router({ mergeParams: true })
router.use(requireAuth, requireWorkspaceAccess, requireWorkspaceRoles('owner', 'admin'))
router.get('/', listTeam)
router.post('/', addTeamMember)
router.patch('/:memberId', updateTeamMember)
export default router

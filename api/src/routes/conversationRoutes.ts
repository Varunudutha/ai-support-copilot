import { Router } from 'express'
import {
  createConversation,
  getConversation,
  listConversations,
  loadConversationMessages,
  sendConversationMessage,
  updateConversation,
} from '../controllers/conversationController.js'
import { requireAuth } from '../middleware/requireAuth.js'
import { requireWorkspaceAccess, requireWorkspaceRoles } from '../middleware/workspaceAccess.js'

const router = Router({ mergeParams: true })

router.use(requireAuth, requireWorkspaceAccess)
router.get('/', listConversations)
router.post('/', requireWorkspaceRoles('owner', 'admin', 'agent'), createConversation)
router.get('/:conversationId', getConversation)
router.patch('/:conversationId', requireWorkspaceRoles('owner', 'admin', 'agent'), updateConversation)
router.get('/:conversationId/messages', loadConversationMessages)
router.post('/:conversationId/messages', requireWorkspaceRoles('owner', 'admin', 'agent'), sendConversationMessage)

export default router

import { Router } from 'express'
import { createTicket, getTicket, listTickets, ticketOptions, updateTicket, getConversationTicket, convertConversationTicket } from '../controllers/ticketController.js'
import { requireAuth } from '../middleware/requireAuth.js'
import { requireWorkspaceAccess, requireWorkspaceRoles } from '../middleware/workspaceAccess.js'

const router = Router({ mergeParams: true })
router.use(requireAuth, requireWorkspaceAccess)
router.get('/', listTickets)
router.get('/options', ticketOptions)
router.get('/from-conversation/:conversationId', getConversationTicket)
router.post('/from-conversation/:conversationId', requireWorkspaceRoles('owner', 'admin', 'agent'), convertConversationTicket)
router.get('/:ticketId', getTicket)
router.post('/', requireWorkspaceRoles('owner', 'admin', 'agent'), createTicket)
router.patch('/:ticketId', requireWorkspaceRoles('owner', 'admin', 'agent'), updateTicket)
export default router

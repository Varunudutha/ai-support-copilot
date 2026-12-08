# M11 — Release readiness (draft)

Baseline: main at d2e6b18345073b45cba83f8237efd15d197af9bc, PRs #1–#19 merged. Static audit and private staging scaffold, not a verified production release.

## Included changes

- Dockerfiles for API, web, embeddings, a private Compose stack with Ollama initialization, persistent model/document volumes, same-origin Nginx routing, and CI checks for all three source projects.
- Fix settings root URL while preserving legacy nested routes; restrict sensitive webhook and integration reads to administrators; omit signing secrets and headers from webhook lists.
- Honor zero configured RAG conversation-history length.
- The public widget and webhook test endpoint are intentionally blocked at the staging gateway. This is containment for private testing, not an application-level security fix. Do not expose the API or stack to the Internet.

## Remaining release gates

- M08: real AI assistant settings UI; apply tone, length, language, citation settings and escalation; bound conversation context and collect feedback. Confidence is retrieval similarity, not calibrated probability.
- M09: replace sample overview data; connect analytics UI; define resolution and timing semantics; populate metrics and tenant-scoped feedback/surveys; verify export and empty states.
- M10: workspace settings UI; membership/invitations, ticket workflow (or remove unfinished navigation for MVP). Integration test currently checks config only, not connectivity. Add actual event delivery, retries, notifications and credential protection.
- Widget: customer-session authentication, widget-only conversation scope, strict allowed origins and CORS, correct script path and server API base, trustworthy rate limits and cross-tenant/customer tests. Fix anonymous customer matching and email requirement behavior. Do not expose until secure.
- Webhooks: protect outbound requests from SSRF including DNS rebinding, private destinations, redirects, excessive responses; validate custom headers; redact sensitive logs; enforce RBAC; rotate exposed secrets where necessary. Test application-layer protection before unblocking.
- Production: HTTPS, secure cookies, explicit trusted proxies, readiness including Atlas and model checks, backups, secrets management, monitored egress, dependency review, CI/E2E, logging and rollback. Update stale root README. Pin container and Python dependency versions before deployment.

## Start a private staging stack

Prerequisites: Docker Compose v2, Atlas staging database with Vector Search, staging network access, sufficient RAM/disk (suggest 8 GB for local development, more for concurrency).

1. Create an ignored root file `.env.staging`, containing `MONGODB_URI` for a separate Atlas database and `JWT_ACCESS_SECRET` with at least 32 random characters. Use a separate minimally privileged database user. Do not use or commit production credentials.
2. Create a Vector Search index named `knowledge_chunks_vector_index` on the `knowledgechunks` collection, using `api/atlas/knowledge_chunks_vector_index.json`; wait for READY. If collection is not yet created, start the stack and upload a test document first.
3. Run:

   ```sh
   docker compose --env-file .env.staging -f compose.staging.yml config --quiet
   docker compose --env-file .env.staging -f compose.staging.yml up --build -d
   docker compose --env-file .env.staging -f compose.staging.yml ps
   ```

4. Open http://localhost:8080 and http://localhost:8080/api/health. First model downloads require Internet access. The embedding model loads lazily; health alone does not prove embeddings work.
5. Exercise signup, login, refresh, logout, multiple workspaces, document uploads/deletion, RAG answers with citations and unsupported questions, customer messages and agent handoff. Confirm records survive restarts and workspace A cannot access B. Verify blocked endpoints return 503. Do not tunnel or forward the staging port.
6. Stop with `docker compose --env-file .env.staging -f compose.staging.yml down`. Do not add `-v` unless intentionally deleting volumes.

This setup uses development-mode cookies over loopback HTTP. Production must use NODE_ENV=production, COOKIE_SECURE=true, a real HTTPS origin and reviewed network controls. Do not use this compose file as-is on a public VPS. No pricing or hosting account is assumed.

## Verification

The previous PRs reported 69 API tests passing, not a new run. The repository could not be cloned in the current execution environment and GitHub rejected branch creation with 403. These changes have not been built or executed against the full application. CI is added to enable fresh tests after push; the workflow may require GitHub workflow write permission. Complete all checks and a private staging smoke test before merging.

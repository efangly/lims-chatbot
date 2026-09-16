# lims-chatbot-service

NestJS microservice that will host the SM-LIMS AI chatbot, rebuilt on
**LangGraph.js** instead of the old Oracle-based POC that used to live in
the Go backend (`../backend`).

## Relationship to the Go backend and its MCP server

- `../backend` is the Go, hexagonal-architecture LIMS API (system of
  record, Postgres). It issues the JWTs every user session uses across the
  whole platform.
- `../backend` also hosts (or will host — see "MCP server" below) a
  Go **MCP server** exposing typed, read-only tools over MCP's Streamable
  HTTP transport (e.g. `getSampleById`, `listInventoryLowStock`,
  `searchTestResults`, `listPurchaseOrders`, ...), reading Postgres
  directly through the Go backend's existing repositories.
- This service (`lims-chatbot-service`) does **not** talk to Postgres or
  Oracle directly. It verifies the same JWTs the Go backend issues, then
  (in a later phase) drives a LangGraph agent that calls out to the MCP
  server for any data it needs, and returns a natural-language answer.

This repo is a **separate git repository** and a **separate deployable**
from `../backend`. It has no build/runtime dependency on the Go repo; the
two are only related through the shared JWT secret and the MCP contract.

## Current phase: scaffolding only

This repo currently implements **Phase 3** of the chatbot migration plan
(see `../backend`'s planning docs / `docs/chatbot-frontend-integration.md`,
`docs/chatbot-acceptance-checklist.md` for behavioral context). That means:

- JWT verification (`src/auth/`) — works today, matches the Go backend's
  claim shape and HS256 signing.
- An MCP client (`src/mcp/`) — works today against any Streamable HTTP MCP
  server, but **there is no chat endpoint yet**. There is nothing in this
  service that calls the MCP client in a real request path yet.
- Config validation (`src/config/`) — works today.
- **No `/chat` (or `/ai/chat`) endpoint, no LangGraph graph.** That is
  Phase 4, a separate follow-up piece of work. The Go side has since
  published its MCP tool catalog (`backend/docs/mcp-server-tools.md`) and
  this service's MCP client has been reconciled against it — see
  "MCP client" below.

Because there's no chat endpoint yet, **this service can be started
without a running MCP server** — nothing calls it at boot. Once Phase 4
lands, exercising the chat flow for real will require a running MCP
server (see `MCP_SERVER_URL` below).

## Local development

### Prerequisites

- Node.js v24+, npm v11+ (this project intentionally uses npm, not
  pnpm/yarn).

### Setup

```bash
npm install
cp .env.example .env
# then edit .env — see the "Environment variables" section below
npm run start:dev
```

The app boots even without a reachable MCP server; env validation still
requires all variables below to be *present* (see `src/config/env.validation.ts`).

### Environment variables

See `.env.example` for the full list with comments. Summary:

| Variable | Required | Notes |
|---|---|---|
| `JWT_ACCESS_SECRET` | yes | Must match the Go backend's `JWT_ACCESS_SECRET` exactly — same signing secret, HS256. |
| `MCP_SERVER_URL` | yes | Base URL of the Go MCP server, e.g. `http://mcp-server.internal:8090`. |
| `MCP_SERVICE_API_KEY` | yes | Static service-to-service credential sent as `X-Service-Api-Key` on every MCP call. |
| `ANTHROPIC_API_KEY` | yes (reserved) | Not used until Phase 4. |
| `CHATBOT_MODEL` | yes (has a default) | Not used until Phase 4. Defaults to `claude-haiku-4-5-20251001`. |
| `PORT` | yes (has a default) | Defaults to `3000`. |

Config is validated at boot with **zod** (see "Config validation" below) —
the app refuses to start if a required variable is missing, with a
message listing exactly which ones.

### Scripts

- `npm run start:dev` — run with hot reload.
- `npm run build` — compile to `dist/`.
- `npm test` — run unit tests (Jest).
- `npm run test:e2e` — run e2e tests (Jest, against a real Nest app instance).
- `npm run test:cov` — unit tests with coverage.
- `npm run lint` — ESLint (`--fix`).
- `npm run format` — Prettier.

## Architecture notes

### JWT verification (`src/auth/`)

- Library: **`@nestjs/jwt`** (over raw `jsonwebtoken`) — it's the more
  idiomatic NestJS integration (DI-friendly, async config via
  `JwtModule.registerAsync`), and it wraps `jsonwebtoken` under the hood
  so there's no loss of control over algorithm/secret.
- `JwtAuthGuard` verifies `Authorization: Bearer <token>` with HS256 +
  `JWT_ACCESS_SECRET`, and attaches the decoded claims to `request.user`.
- `src/auth/jwt-claims.interface.ts` mirrors the Go backend's claim shape
  **exactly** (`user_id`, `name`, `role`, `permissions?`, `iat`, `exp`) —
  field names/casing matter here because this service parses the same
  tokens the Go backend issues.
- `@RequirePermission('chatbot:view')` (a `SetMetadata` decorator) +
  `PermissionsGuard` check `request.user.permissions` for a given
  `"module:action"` string, rejecting with 403 otherwise. Apply
  `JwtAuthGuard` before `PermissionsGuard` on any route that uses both.

### MCP client (`src/mcp/`)

- Library: the official **`@modelcontextprotocol/sdk`**, Streamable HTTP
  transport (`StreamableHTTPClientTransport`).
- `McpClientService` implements `IMcpClient` (`src/mcp/mcp-client.interface.ts`)
  so it stays mockable regardless of SDK changes.
- **Design decision — explicit token argument, not `Scope.REQUEST`:**
  every call (`listTools`, `callTool`) takes the end user's access token as
  an explicit argument rather than making the service request-scoped.
  Making it request-scoped would force every consumer up the DI graph to
  become request-scoped too (worse performance, harder to test) for a
  need that's really just "pass this one string into the method call."
  Both `X-Service-Api-Key` (`MCP_SERVICE_API_KEY`) and
  `Authorization: Bearer <user JWT>` are attached to every tool call.
- **Connection strategy — connect-on-first-use, no persistent connection
  at boot:** nothing connects to the MCP server until a tool is actually
  invoked, and each call opens/tears down its own transport (since the
  forwarded JWT can differ per call). This means an unreachable MCP server
  cannot crash the app at startup — there's currently no code path that
  calls it at startup anyway, since there's no chat endpoint yet.
- **Reconciled against `backend/docs/mcp-server-tools.md`** (Phase 1's
  published tool catalog). `McpClientService`/`IMcpClient` stay generic
  (transport-only, no LIMS knowledge) — the actual typed contract lives in
  `src/mcp/lims-mcp.types.ts` (the 8 tool names as `LimsMcpTool`, plus
  `Sample`/`TestResult`/`InventoryItem`/`PurchaseOrder` and every tool's
  input/output shape, kept in sync **by hand** with the Go-side doc — if
  that file changes, update this one to match) and
  `src/mcp/lims-mcp-tools.service.ts` (typed wrapper methods, e.g.
  `getSampleById(...)`, on top of the generic `callTool`).
  - The Go MCP server (`github.com/modelcontextprotocol/go-sdk`'s
    `AddTool`) returns the typed output in `CallToolResult.structuredContent`
    on every successful call, not just a JSON-text blob — `McpToolCallResult`
    now has a `structuredContent` field, and `LimsMcpToolsService` reads
    that first, falling back to parsing the first text content block as
    JSON only if `structuredContent` is absent (defensive, for other MCP
    servers).
  - Tool-level failures (`isError: true` — bad input, not found, missing
    `chatbot:view`) now throw `McpToolError` (distinct from
    `McpConnectionError`, which is a transport/connectivity failure) with
    the Go handler's human-readable message, per the doc's "Error
    handling" section. The future Phase 4 chat graph should catch
    `McpToolError` and feed the message back to the LLM so it can
    self-correct, and treat `McpConnectionError` as "assistant
    unavailable".
  - Phase 4 should build the LangGraph tool-calling node against
    `LimsMcpToolsService`'s typed methods, not `McpClientService` directly.

### Config management (`src/config/`)

- Validation: **zod**, not Joi — see the rationale comment at the top of
  `src/config/env.validation.ts`. In short: it gives one schema that is
  both the runtime validator and the source of the static `Env` type, and
  matches the "typed config struct, fail fast at boot" philosophy of the
  Go backend's `internal/config/config.go`.
- `ANTHROPIC_API_KEY` and `CHATBOT_MODEL` are required (not optional)
  even though nothing uses them yet in Phase 3 — this is a deliberate
  choice for forward-compatibility, so every environment this service
  runs in is already correctly provisioned before Phase 4 needs them.
  `CHATBOT_MODEL` has a default (`claude-haiku-4-5-20251001`) so local dev
  doesn't need to set it explicitly.

## What's explicitly NOT in this repo yet

- No `/chat` or `/ai/chat` controller/endpoint.
- No LangGraph `StateGraph`, no ReAct-style agent/tools loop.
- No Anthropic model binding.
- These are Phase 4 of the migration plan, to be done once this
  scaffolding and the Go MCP server (Phase 1) are both stable.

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

## Current phase: chat endpoint + LangGraph graph implemented

This repo now implements **Phase 4** of the chatbot migration plan (see
`../backend`'s planning docs / `docs/chatbot-frontend-integration.md`,
`docs/chatbot-acceptance-checklist.md` for behavioral context), on top of
Phase 3's scaffolding:

- JWT verification (`src/auth/`) — matches the Go backend's claim shape and
  HS256 signing.
- An MCP client (`src/mcp/`) — a generic Streamable HTTP MCP transport
  wrapper (`McpClientService`) plus a typed convenience layer
  (`LimsMcpToolsService`) reconciled against `backend/docs/mcp-server-tools.md`.
- Config validation (`src/config/`).
- **`POST /chat`** (`src/chatbot/`) — a LangGraph.js `StateGraph`
  (`src/chatbot/graph/chatbot.graph.ts`) implementing a ReAct-style
  `agent -> tools -> agent` loop against the 8 LIMS MCP tools, guarded by
  `JwtAuthGuard` + `RequirePermission('chatbot:view')`. See "Chat endpoint"
  below for the request/response shape and error mapping.

Since the chat endpoint now calls the MCP client for real, exercising it
end-to-end requires a running MCP server (`MCP_SERVER_URL`) and a valid
`ANTHROPIC_API_KEY` (or `LMSTUDIO_BASE_URL` with `LLM_PROVIDER=lmstudio`). The app still boots without either — nothing calls
them until a request hits `POST /chat`.

## Chat endpoint

`POST /chat` (internal route; the external gateway path, e.g. `/ai/chat`,
is a Phase 5 infra/HTTPRoute concern, not this service's routing).

**Auth**: `Authorization: Bearer <access_token>` (same JWT as every other
LIMS endpoint) + permission `chatbot:view`, enforced by `JwtAuthGuard` +
`PermissionsGuard`/`@RequirePermission('chatbot:view')`
(`src/chatbot/chatbot.controller.ts`). The same token is forwarded to the
MCP server so Go enforces RBAC against the real user, per the Phase 1
credential-forwarding contract.

**Request**: `{ "question": string }`, 1–500 characters, checked in Unicode
code points (not UTF-16 units) since questions are Thai text — see
`src/chatbot/dto/chat-request.dto.ts`.

**Response (200)**, envelope-wrapped:

```json
{
  "success": true,
  "data": {
    "answer": "มี 3 sample ที่ค้าง pending เกิน 7 วัน:\n\n| รหัส | ... |",
    "toolCalls": [
      { "tool": "listSamplesByStatus", "args": { "status": "pending", "olderThanDays": 7 } }
    ],
    "elapsedMs": 6120
  }
}
```

`toolCalls` is the user-facing replacement for the old Go API's
`sql_queries` (shown in a frontend accordion for stakeholder trust — see
`docs/chatbot-acceptance-checklist.md`'s "หมายเหตุสำคัญ" #1). `rows` and
`cache_read_tokens`/`cache_write_tokens` were dropped (see
`src/chatbot/dto/chat-response.dto.ts` for the full rationale).

**Errors**, same envelope shape, `{ success: false, error: { code, message } }`
(`src/chatbot/chatbot-exception.filter.ts`):

| HTTP | `error.code` | When |
|---|---|---|
| 400 | `validation_failed` | empty/over-500-char question |
| 401 / 403 | `http_error` | missing/invalid token, missing `chatbot:view` |
| 502 | `assistant_partial_failure` | an `McpToolError` escaped the graph (normally the `tools` node feeds these back to the LLM to self-correct instead) |
| 503 | `assistant_unavailable` | `McpConnectionError` — MCP server unreachable. **This replaces the old Go API's overloaded 404** ("whole feature unavailable"); frontend should treat 503 here the way it used to treat 404 |
| 500 | `internal_error` | LLM API error, timeout, or any other unexpected failure |

See `docs/future-extensions.md` for the RAG and persistent-memory extension
points left in the graph, and `chatbot.graph.ts`'s top-of-file comment for
exactly where they'd be wired in.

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
| `LLM_PROVIDER` | no (default `anthropic`) | `anthropic` (production) or `lmstudio` (local testing). |
| `ANTHROPIC_API_KEY` | when `anthropic` | Claude API key. |
| `LMSTUDIO_BASE_URL` | when `lmstudio` | OpenAI-compatible LM Studio endpoint, e.g. `http://localhost:1234/v1`. |
| `LMSTUDIO_API_KEY` | no (default `lm-studio`) | Ignored by LM Studio; the SDK just needs a non-empty value. |
| `CHATBOT_MODEL` | yes | e.g. `claude-haiku-4-5-20251001`, or the identifier shown in LM Studio (must support tool calling). |
| `CORS_ORIGIN` | no | Enable CORS for local frontends (e.g. `*`). Leave empty in production. |
| `PORT` | yes (has a default) | Defaults to `3000`. |

### Manual smoke test (once a real MCP server + LM Studio server are available)

```bash
curl -X POST http://localhost:3000/chat \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <a real access token with chatbot:view>" \
  -d '{"question": "มี sample อะไรบ้างที่ยังค้างสถานะ pending เกิน 7 วัน?"}'
```

Try the 6 scenarios in `docs/chatbot-acceptance-checklist.md` this way, plus
an out-of-scope question (e.g. about Equipment) and a "delete this sample"
request to confirm the read-only/scope refusals in the system prompt
(`src/chatbot/graph/system-prompt.ts`) hold up against a real model.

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
    handling" section. The chat graph's `tools` node
    (`src/chatbot/graph/chatbot.graph.ts`) catches `McpToolError` and feeds
    the message back to the LLM as a `ToolMessage` so it can self-correct,
    and lets `McpConnectionError` propagate out as "assistant unavailable"
    (503, see the "Chat endpoint" section above).
  - The LangGraph tool-calling node (`src/chatbot/graph/`) is built against
    `LimsMcpToolsService`'s typed methods, not `McpClientService` directly.

### Chatbot graph (`src/chatbot/graph/`)

- `chatbot.state.ts` — the `StateGraph` state (`ChatbotState`): `messages`
  (ReAct loop), `question`, `userAccessToken`, `toolCalls` (provenance),
  `answer`, `iterations` (loop guard), plus two commented placeholder
  fields for future work that are not read/written anywhere yet:
  `retrievedContext` (RAG) and `sessionId`/`threadId` (persistent memory).
- `chatbot.tools.ts` — the 8 MCP tools as LangChain `tool()` definitions
  (zod schemas from `src/mcp/lims-mcp.schemas.ts`) bound to the model for
  tool-*selection*, plus `dispatchLimsTool`, the actual execution path used
  by the graph's `tools` node.
- `chatbot.graph.ts` — builds and compiles the `agent -> tools -> agent`
  `StateGraph` once per process (`ChatbotGraphService`, a singleton NestJS
  provider), capped at `MAX_AGENT_ITERATIONS` (5, matching the old Go
  backend's manual tool-use loop cap) agent turns. The end user's JWT is
  threaded through graph **state** (`state.userAccessToken`), not baked
  into a per-request tool closure — see the doc comment on
  `userAccessToken` in `chatbot.state.ts` for why.
- `checkpointer.provider.ts` — the `MemorySaver` (in-memory only) behind a
  `CHATBOT_CHECKPOINTER` DI token, so swapping in a persistent checkpointer
  later is a one-file change (see `docs/future-extensions.md`).
- `system-prompt.ts` — Thai-language, 4-domain-scoped, read-only-refusal
  system prompt. Does **not** embed any SQL/schema text — the MCP tools'
  own JSON schema descriptions carry that now.

### Config management (`src/config/`)

- Validation: **zod**, not Joi — see the rationale comment at the top of
  `src/config/env.validation.ts`. In short: it gives one schema that is
  both the runtime validator and the source of the static `Env` type, and
  matches the "typed config struct, fail fast at boot" philosophy of the
  Go backend's `internal/config/config.go`.
- `LLM_PROVIDER` (`anthropic` default, or `lmstudio`) picks the chat model
  built at process start (`ChatbotGraphService.createModel`). Only the
  selected provider's variables are required (`ANTHROPIC_API_KEY`, or
  `LMSTUDIO_BASE_URL`); `CHATBOT_MODEL` is always required. Production uses
  `anthropic`; `lmstudio` is for local model testing.

## What's explicitly NOT in this repo yet

- No persistent conversation memory (multi-turn) — `MemorySaver` only, and
  a fresh thread per request (single-turn, matching the old Go behavior).
- No RAG retrieval node.
- No integration test against a real, running MCP server (unit tests mock
  `LimsMcpToolsService`/`ChatOpenAI` — no real LLM calls
  happen in this repo's test suite). Wiring that up against a real MCP
  server + LM Studio server is Phase 5 (Integration & Cutover).
- See `docs/future-extensions.md` for the RAG/persistent-memory extension
  points and how they'd be added without a graph rewrite.

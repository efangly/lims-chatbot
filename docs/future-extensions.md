# Future extensions

This document collects extension points the Phase 4 LangGraph chat graph
was deliberately built to leave room for, per the migration plan
(`ai-chatbot-groovy-spindle.md`, Phase 6). The graph itself
(`src/chatbot/graph/chatbot.graph.ts`) and its state shape
(`src/chatbot/graph/chatbot.state.ts`) exist now (Phase 4) — this document
says exactly where each future piece would slot in.

## RAG retrieval node

**State field**: `retrievedContext?: Document[]`, declared in
`src/chatbot/graph/chatbot.state.ts` (the `// --- Future extension point:
RAG retrieval` block). It is declared but never populated or read anywhere
today.

**Where to wire it in**: `src/chatbot/graph/chatbot.graph.ts`, in
`buildGraph()`:

1. Add a `retrieve` node (an async function `(state) => Partial<ChatbotStateType>`
   that queries a vector store with `state.question` and returns
   `{ retrievedContext: [...] }`), the same way `agentNode`/`toolsNode`/
   `finalizeNode` are defined today.
2. Replace the single line `.addEdge(START, 'agent')` (currently right
   before `.addConditionalEdges('agent', shouldContinue, ...)`) with:
   ```ts
   .addEdge(START, 'retrieve')
   .addEdge('retrieve', 'agent')
   ```
3. In `agentNode`, fold `state.retrievedContext` into the messages sent to
   the model — e.g. append it as an extra `SystemMessage`/`HumanMessage`
   segment before `...state.messages`, right next to where
   `CHATBOT_SYSTEM_PROMPT` is added today.

No other node (`tools`, `finalize`), no edge besides the one above, and no
change to `ChatbotService`/`ChatbotController`/the DTOs is required — the
`shouldContinue` conditional edge and the `agent -> tools -> agent` loop
are unaffected by adding a node upstream of `agent`.

**Infra needed**: a vector store. Not decided yet — candidates are
`pgvector` (if this repo ever gets its own Postgres, or by querying the Go
backend's Postgres through a new read-only MCP tool) or a managed vector
DB (e.g. Pinecone/Qdrant Cloud). Whichever is chosen, the retrieval call
belongs entirely inside the new `retrieve` node — nothing elsewhere in the
graph needs to know how retrieval works.

## Persistent conversation memory

**Checkpointer factory**: `src/chatbot/graph/checkpointer.provider.ts`.
Today `createChatbotCheckpointer()` returns LangGraph's in-memory
`MemorySaver`. Swap that one `new MemorySaver()` call for a durable
`BaseCheckpointSaver` implementation (e.g. a Postgres- or Redis-backed
one) — this is the **only file** that needs to change for the storage
swap, since `ChatbotGraphService` only depends on the `BaseCheckpointSaver`
interface via the `CHATBOT_CHECKPOINTER` DI token, never on `MemorySaver`
directly.

**Thread keying**: `src/chatbot/graph/chatbot.state.ts` already reserves
`sessionId` and `threadId` fields on `ChatbotState` (unused today).
`ChatbotGraphService.run()` in `chatbot.graph.ts` currently generates a
fresh `randomUUID()` as the LangGraph `thread_id` on every call
(`const threadId = randomUUID();`, followed by
`{ configurable: { thread_id: threadId } }` passed to
`this.graph.invoke(...)`) — this is what makes every request single-turn
today, matching the old Go backend's behavior
(`docs/chatbot-frontend-integration.md` section 4: "Single-turn — ไม่มี
memory ข้ามคำถาม").

To add multi-turn memory:

1. Accept an optional `sessionId` in `ChatRequestDto`
   (`src/chatbot/dto/chat-request.dto.ts`).
2. Thread it through `ChatbotService.ask()` -> `ChatbotGraphService.run()`.
3. In `run()`, use the caller-supplied `sessionId` as the LangGraph
   `thread_id` (falling back to a fresh `randomUUID()` when absent) instead
   of always generating a new one.
4. With a durable checkpointer in place (see above), LangGraph will then
   resume the same `messages` history across requests sharing a
   `sessionId` — the `messages` field's reducer (from `MessagesAnnotation`,
   spread into `ChatbotState`) already concatenates rather than replaces,
   so no state-shape change is needed for history to accumulate correctly.

## MCP tool set is additive-extensible

Adding a new MCP tool (e.g. covering Equipment/Document/Environment, if
scope ever expands past the current 4 domains) is entirely a Go-side change:

1. Add the new tool + Postgres-backed handler in
   `backend/internal/adapters/mcp/tools/`, following the existing pattern.
2. Publish its schema in `backend/docs/mcp-server-tools.md`.
3. On the NestJS side, add the matching TypeScript input/output shapes to
   `src/mcp/lims-mcp.types.ts`, a zod schema to `src/mcp/lims-mcp.schemas.ts`,
   a typed wrapper method to `src/mcp/lims-mcp-tools.service.ts`, and one
   more `tool(...)` entry + `dispatchLimsTool` case in
   `src/chatbot/graph/chatbot.tools.ts`.

No change to `chatbot.graph.ts`'s graph structure (nodes/edges) is needed —
the `agent`/`tools` nodes are already generic over "whatever's in
`limsTools`". Only the system prompt
(`src/chatbot/graph/system-prompt.ts`) would need its scope list widened if
a new domain is added on purpose (as opposed to a tool the model still
shouldn't proactively offer).

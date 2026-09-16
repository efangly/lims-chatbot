import { Annotation, MessagesAnnotation } from '@langchain/langgraph';
import type { Document } from '@langchain/core/documents';

/**
 * Provenance record for one MCP tool call made while answering a question.
 * This is the user-facing replacement for the old Go backend's
 * `sql_queries` field -- see `docs/chatbot-acceptance-checklist.md`'s
 * "หมายเหตุสำคัญ" #1: that field was rendered in a frontend accordion
 * ("ดู SQL ที่ใช้") to build stakeholder trust, not just an internal debug
 * log, so `toolCalls` must stay populated all the way into
 * `ChatResponseDto`, not just logged server-side.
 */
export interface ChatToolCallRecord {
  tool: string;
  args: Record<string, unknown>;
}

/**
 * Graph state shape, built agentic-ready from day one (migration plan
 * decision #1) even though today's flow is a single-turn ReAct loop, so RAG
 * and persistent multi-turn memory can be layered on later without a graph
 * rewrite (see `docs/future-extensions.md` and the extension-point comments
 * in `chatbot.graph.ts`).
 *
 * `messages` (spread in from `MessagesAnnotation`) drives the ReAct loop:
 * HumanMessage (the question) -> AIMessage (tool calls or final answer) ->
 * ToolMessage (results) -> ... -> final AIMessage with no further tool
 * calls.
 */
export const ChatbotState = Annotation.Root({
  ...MessagesAnnotation.spec,

  /** The original user question, kept alongside `messages` for logging/DTO mapping convenience. */
  question: Annotation<string>,

  /**
   * The end user's JWT access token, forwarded to every MCP tool call so
   * the Go MCP server enforces RBAC against the real caller, not a service
   * identity (migration plan decision #5).
   *
   * DESIGN DECISION: threaded through graph STATE, not baked into the tool
   * definitions as a per-request closure. The compiled graph and the
   * `ChatAnthropic.bindTools(...)` call happen ONCE, at module
   * initialization (`ChatbotGraphService`), and are reused across requests
   * for performance (no per-request model/graph rebuild). The tool
   * *definitions* (name/schema/description bound to the model, see
   * `chatbot.tools.ts`) are request-independent -- only the credential used
   * when a tool call actually *executes* differs per request, and that
   * happens in the `tools` node, which has full access to state. Reading
   * `state.userAccessToken` there keeps the compiled graph/model binding a
   * clean singleton.
   */
  userAccessToken: Annotation<string>,

  /** Every MCP tool call made while answering this question, in call order. */
  toolCalls: Annotation<ChatToolCallRecord[]>({
    reducer: (existing, incoming) => existing.concat(incoming),
    default: () => [],
  }),

  /** Final natural-language (Thai) answer, set by the `finalize` node once the ReAct loop ends. */
  answer: Annotation<string>({
    reducer: (_current, update) => update,
    default: () => '',
  }),

  /**
   * ReAct loop guard, incremented once per `agent` node run. The old Go
   * backend capped its manual tool-use loop at 5 turns (migration plan
   * decision #5); `MAX_AGENT_ITERATIONS` in `chatbot.graph.ts` generalizes
   * that cap so a confused model can't loop indefinitely and burn real
   * Anthropic API tokens on every `agent -> tools -> agent` cycle.
   */
  iterations: Annotation<number>({
    reducer: (_current, update) => update,
    default: () => 0,
  }),

  // --- Future extension point: RAG retrieval (see docs/future-extensions.md) ---
  // Not populated or read anywhere today. A future `retrieve` node would
  // run BEFORE the `agent` node (see the top-of-file comment in
  // chatbot.graph.ts for exactly where to splice it into the graph),
  // populate this field from a vector store, and the `agent` node would
  // fold it into the messages it sends the model.
  retrievedContext: Annotation<Document[] | undefined>({
    reducer: (_current, update) => update,
    default: () => undefined,
  }),

  // --- Future extension point: persistent conversation memory ---
  // Unused today -- this endpoint is single-turn only, matching the old Go
  // backend's behavior (`docs/chatbot-frontend-integration.md` section 4:
  // "Single-turn -- ไม่มี memory ข้ามคำถาม"). Reserved so a future durable
  // checkpointer (see `checkpointer.provider.ts`) can key persisted
  // conversation state by these once multi-turn memory ships.
  sessionId: Annotation<string | undefined>({
    reducer: (_current, update) => update,
    default: () => undefined,
  }),
  threadId: Annotation<string | undefined>({
    reducer: (_current, update) => update,
    default: () => undefined,
  }),
});

export type ChatbotStateType = typeof ChatbotState.State;

import { MemorySaver } from '@langchain/langgraph';
import type { BaseCheckpointSaver } from '@langchain/langgraph';

export const CHATBOT_CHECKPOINTER = Symbol('CHATBOT_CHECKPOINTER');

/**
 * Factory boundary for the graph's checkpointer (migration plan decision
 * #2): this phase uses LangGraph's in-memory `MemorySaver` only -- no
 * Postgres/Redis-backed checkpointer, no new database for this repo yet.
 *
 * When persistent multi-turn conversation memory ships (see
 * `docs/future-extensions.md`), swap the `new MemorySaver()` below for a
 * durable checkpointer (e.g. a Postgres- or Redis-backed
 * `BaseCheckpointSaver` implementation), keyed by the `sessionId`/
 * `threadId` fields already reserved on `ChatbotState`. This is the ONLY
 * file that needs to change to make that swap: `ChatbotGraphService`
 * depends on the `BaseCheckpointSaver` interface via the `CHATBOT_CHECKPOINTER`
 * DI token below, never on `MemorySaver` directly.
 */
export function createChatbotCheckpointer(): BaseCheckpointSaver {
  return new MemorySaver();
}

export const chatbotCheckpointerProvider = {
  provide: CHATBOT_CHECKPOINTER,
  useFactory: createChatbotCheckpointer,
};

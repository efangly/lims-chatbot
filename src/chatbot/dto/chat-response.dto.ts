/**
 * Response shape (migration plan decision #8). `toolCalls` takes over
 * `sql_queries`'s trust-building role from the old Go API
 * (`docs/chatbot-frontend-integration.md` section 1/4: shown in a frontend
 * accordion "ดู SQL ที่ใช้" so stakeholders can see the answer came from
 * real data) -- the frontend is expected to render something like
 * "tool: listSamplesByStatus, args: {status: pending, olderThanDays: 7}"
 * instead of raw SQL, but that rendering choice belongs to a later
 * (frontend) phase, not this one.
 *
 * Dropped from the old shape: `sql_queries` (replaced by `toolCalls`),
 * `rows` (no longer a meaningful single number across heterogeneous typed
 * tool outputs -- `toolCalls[].args`/the answer text carry equivalent
 * information), `cache_read_tokens`/`cache_write_tokens` (confirmed pure
 * telemetry, never shown to users -- see
 * docs/chatbot-acceptance-checklist.md's "หมายเหตุสำคัญ" #2).
 */
export class ChatToolCallDto {
  tool!: string;
  args!: Record<string, unknown>;
}

export class ChatResponseDto {
  /** Thai-language Markdown answer (tables/bold/bullets), same rendering contract as the old API. */
  answer!: string;

  /** Every MCP tool call made while answering, in call order -- user-facing provenance. */
  toolCalls!: ChatToolCallDto[];

  /** Wall-clock time for the whole request (LLM calls + MCP tool calls), in milliseconds. */
  elapsedMs!: number;
}

/** Success envelope -- see ChatbotExceptionFilter for the matching error envelope shape. */
export class ChatSuccessEnvelopeDto {
  success!: true;
  data!: ChatResponseDto;
}

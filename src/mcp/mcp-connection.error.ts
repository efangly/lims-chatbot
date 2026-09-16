/**
 * Thrown when the MCP server is unreachable or returns a transport-level
 * error. Kept distinct from tool-level errors (a tool executing but
 * returning `isError: true`) so callers (eventually the Phase 4 chat graph)
 * can decide whether to surface a "assistant is temporarily unavailable"
 * message vs. a normal answer.
 */
export class McpConnectionError extends Error {
  constructor(
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'McpConnectionError';
  }
}

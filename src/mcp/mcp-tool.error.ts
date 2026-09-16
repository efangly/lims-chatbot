/**
 * Thrown when an MCP tool call completes (the transport/RBAC checks passed)
 * but the tool itself reports `isError: true` - e.g. bad input, "not
 * found", or "permission denied: missing chatbot:view" per
 * docs/mcp-server-tools.md's "Error handling" section. Kept distinct from
 * McpConnectionError so callers can tell "the assistant is unreachable"
 * apart from "the assistant answered but this specific lookup failed" (the
 * latter is normally something the Phase 4 chat graph should feed back to
 * the LLM so it can self-correct, not a hard failure).
 */
export class McpToolError extends Error {
  constructor(
    public readonly toolName: string,
    message: string,
  ) {
    super(message);
    this.name = 'McpToolError';
  }
}

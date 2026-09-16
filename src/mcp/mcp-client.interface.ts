/**
 * Small interface in front of McpClientService so it stays mockable in
 * tests regardless of how the underlying @modelcontextprotocol/sdk API
 * evolves.
 */
export interface McpTool {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
}

export interface McpToolCallResult {
  content: unknown;
  /**
   * Typed JSON payload for the tool's `Out` value. The Go MCP server
   * (github.com/modelcontextprotocol/go-sdk's `AddTool`) populates this on
   * every successful call in addition to a JSON-text fallback in `content` -
   * see docs/mcp-server-tools.md in the backend repo. Prefer this over
   * parsing `content` whenever it is present.
   */
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export interface IMcpClient {
  /**
   * Discovers the tools currently published by the MCP server (e.g.
   * getSampleById, listInventoryLowStock, ...). `userAccessToken` is the
   * original end-user JWT from the incoming HTTP request, forwarded to the
   * MCP server so it can enforce RBAC per Phase 1's contract.
   */
  listTools(userAccessToken: string): Promise<McpTool[]>;

  /**
   * Invokes a named MCP tool with the given arguments, forwarding both the
   * static service credential and the end user's JWT.
   */
  callTool(
    toolName: string,
    args: Record<string, unknown>,
    userAccessToken: string,
  ): Promise<McpToolCallResult>;
}

export const MCP_CLIENT = Symbol('MCP_CLIENT');

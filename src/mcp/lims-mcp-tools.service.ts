import { Inject, Injectable } from '@nestjs/common';
import {
  IMcpClient,
  MCP_CLIENT,
  McpToolCallResult,
} from './mcp-client.interface';
import { McpToolError } from './mcp-tool.error';
import {
  GetInventoryItemByIdInput,
  GetSampleByIdInput,
  InventoryItem,
  LimsMcpTool,
  ListInventoryLowStockOutput,
  ListPurchaseOrdersByItemInput,
  ListPurchaseOrdersInput,
  ListPurchaseOrdersOutput,
  ListSamplesByCustodianNameInput,
  ListSamplesByStatusInput,
  ListSamplesOutput,
  PurchaseOrder,
  Sample,
  SearchTestResultsInput,
  SearchTestResultsOutput,
} from './lims-mcp.types';

/**
 * Typed convenience layer over `IMcpClient`, reconciled against the real
 * tool catalog published by the Go MCP server
 * (backend/docs/mcp-server-tools.md, Phase 1) rather than the untyped
 * `Record<string, unknown>` args Phase 3 originally guessed at.
 *
 * `McpClientService` stays a thin, generic MCP transport wrapper (it has no
 * idea what "a Sample" is); this service is where LIMS-domain knowledge of
 * the tool catalog lives, so the future Phase 4 chat graph can call
 * `getSampleById(...)` instead of hand-rolling `callTool('getSampleById', ...)`
 * and re-parsing the response shape every time.
 */
@Injectable()
export class LimsMcpToolsService {
  constructor(@Inject(MCP_CLIENT) private readonly mcp: IMcpClient) {}

  async getSampleById(
    input: GetSampleByIdInput,
    userAccessToken: string,
  ): Promise<Sample> {
    return this.call<Sample>(LimsMcpTool.GetSampleById, input, userAccessToken);
  }

  async listSamplesByStatus(
    input: ListSamplesByStatusInput,
    userAccessToken: string,
  ): Promise<ListSamplesOutput> {
    return this.call<ListSamplesOutput>(
      LimsMcpTool.ListSamplesByStatus,
      input,
      userAccessToken,
    );
  }

  async listSamplesByCustodianName(
    input: ListSamplesByCustodianNameInput,
    userAccessToken: string,
  ): Promise<ListSamplesOutput> {
    return this.call<ListSamplesOutput>(
      LimsMcpTool.ListSamplesByCustodianName,
      input,
      userAccessToken,
    );
  }

  async searchTestResults(
    input: SearchTestResultsInput,
    userAccessToken: string,
  ): Promise<SearchTestResultsOutput> {
    return this.call<SearchTestResultsOutput>(
      LimsMcpTool.SearchTestResults,
      input,
      userAccessToken,
    );
  }

  async listInventoryLowStock(
    userAccessToken: string,
  ): Promise<ListInventoryLowStockOutput> {
    return this.call<ListInventoryLowStockOutput>(
      LimsMcpTool.ListInventoryLowStock,
      {},
      userAccessToken,
    );
  }

  async getInventoryItemById(
    input: GetInventoryItemByIdInput,
    userAccessToken: string,
  ): Promise<InventoryItem> {
    return this.call<InventoryItem>(
      LimsMcpTool.GetInventoryItemById,
      input,
      userAccessToken,
    );
  }

  async listPurchaseOrders(
    input: ListPurchaseOrdersInput,
    userAccessToken: string,
  ): Promise<ListPurchaseOrdersOutput> {
    return this.call<ListPurchaseOrdersOutput>(
      LimsMcpTool.ListPurchaseOrders,
      input,
      userAccessToken,
    );
  }

  async listPurchaseOrdersByItem(
    input: ListPurchaseOrdersByItemInput,
    userAccessToken: string,
  ): Promise<ListPurchaseOrdersOutput> {
    return this.call<ListPurchaseOrdersOutput>(
      LimsMcpTool.ListPurchaseOrdersByItem,
      input,
      userAccessToken,
    );
  }

  /**
   * Shared call path: invoke the tool, then per docs/mcp-server-tools.md's
   * "Error handling" section, distinguish:
   *   - `isError: true` (bad input, not found, missing permission) -> throw
   *     `McpToolError` with the human-readable message the Go handler wrote.
   *   - success -> return `structuredContent` (the Go SDK's `AddTool`
   *     populates this from the handler's typed `Out` value on every
   *     successful call - see backend internal/adapters/mcp/tools/common.go
   *     and github.com/modelcontextprotocol/go-sdk's ToolHandlerFor docs).
   *     Falls back to parsing the first text content block as JSON if
   *     `structuredContent` is ever absent, to tolerate older/other MCP
   *     servers.
   * `McpConnectionError` (unreachable server, transport failure) is not
   * caught here - it propagates as-is from `IMcpClient`.
   */
  private async call<Out>(
    toolName: string,
    args: object,
    userAccessToken: string,
  ): Promise<Out> {
    const result = await this.mcp.callTool(
      toolName,
      args as Record<string, unknown>,
      userAccessToken,
    );

    if (result.isError) {
      throw new McpToolError(
        toolName,
        this.extractErrorMessage(result, toolName),
      );
    }

    if (result.structuredContent) {
      return result.structuredContent as Out;
    }

    return this.parseTextFallback<Out>(result, toolName);
  }

  private extractErrorMessage(
    result: McpToolCallResult,
    toolName: string,
  ): string {
    const text = this.firstTextBlock(result.content);
    return text ?? `MCP tool "${toolName}" reported an error with no message`;
  }

  private parseTextFallback<Out>(
    result: McpToolCallResult,
    toolName: string,
  ): Out {
    const text = this.firstTextBlock(result.content);
    if (!text) {
      throw new McpToolError(
        toolName,
        `MCP tool "${toolName}" returned neither structuredContent nor parsable text content`,
      );
    }
    try {
      return JSON.parse(text) as Out;
    } catch {
      throw new McpToolError(
        toolName,
        `MCP tool "${toolName}" returned unparsable content: ${text}`,
      );
    }
  }

  private firstTextBlock(content: unknown): string | undefined {
    if (!Array.isArray(content)) return undefined;
    const block = content.find(
      (c): c is { type: string; text: string } =>
        typeof c === 'object' &&
        c !== null &&
        'type' in c &&
        (c as { type: unknown }).type === 'text' &&
        typeof (c as { text: unknown }).text === 'string',
    );
    return block?.text;
  }
}

// Re-exported so consumers of this service don't need a separate import
// just to type a `PurchaseOrder`/`Sample` etc. they got back.
export type { Sample, PurchaseOrder, InventoryItem };

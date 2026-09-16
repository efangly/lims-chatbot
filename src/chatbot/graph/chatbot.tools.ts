import { tool } from '@langchain/core/tools';
import {
  getInventoryItemByIdSchema,
  getSampleByIdSchema,
  listInventoryLowStockSchema,
  listPurchaseOrdersByItemSchema,
  listPurchaseOrdersSchema,
  listSamplesByCustodianNameSchema,
  listSamplesByStatusSchema,
  searchTestResultsSchema,
} from '../../mcp/lims-mcp.schemas';
import {
  GetInventoryItemByIdInput,
  GetSampleByIdInput,
  LimsMcpTool,
  LimsMcpToolName,
  ListPurchaseOrdersByItemInput,
  ListSamplesByCustodianNameInput,
  ListSamplesByStatusInput,
} from '../../mcp/lims-mcp.types';
import { LimsMcpToolsService } from '../../mcp/lims-mcp-tools.service';

/**
 * DESIGN DECISION: these `tool()` objects exist ONLY to give
 * `ChatAnthropic.bindTools(...)` the `{ name, description, schema }` triples
 * it needs to produce the tool-use JSON schema the model sees and to parse
 * the model's tool-call arguments. Their `func` is intentionally never
 * invoked -- see `chatbot.graph.ts`'s `tools` node, which reads
 * `tool_calls` off the last `AIMessage` and dispatches to
 * `LimsMcpToolsService` directly via `dispatchLimsTool` below, forwarding
 * the end user's JWT from graph state (`state.userAccessToken`), which
 * isn't available at tool-definition time (these are built once, at module
 * init, and reused across all requests -- see the comment on
 * `userAccessToken` in `chatbot.state.ts`). `tool()` requires *some* `func`
 * to construct a `DynamicStructuredTool`, so each one is a stub that throws
 * if ever accidentally called via `.invoke()`.
 */
function unreachableToolFunc(name: LimsMcpToolName) {
  return (): never => {
    throw new Error(
      `LIMS tool "${name}" should never execute via tool.invoke() - the chatbot graph's ` +
        'tools node dispatches to LimsMcpToolsService directly (see chatbot.tools.ts).',
    );
  };
}

export const limsTools = [
  tool(unreachableToolFunc(LimsMcpTool.GetSampleById), {
    name: LimsMcpTool.GetSampleById,
    description: 'Look up a single sample by its ID.',
    schema: getSampleByIdSchema,
  }),
  tool(unreachableToolFunc(LimsMcpTool.ListSamplesByStatus), {
    name: LimsMcpTool.ListSamplesByStatus,
    description:
      'List samples filtered by status, optionally only those received more than N days ago.',
    schema: listSamplesByStatusSchema,
  }),
  tool(unreachableToolFunc(LimsMcpTool.ListSamplesByCustodianName), {
    name: LimsMcpTool.ListSamplesByCustodianName,
    description: 'List samples held by a custodian, matched by display name.',
    schema: listSamplesByCustodianNameSchema,
  }),
  tool(unreachableToolFunc(LimsMcpTool.SearchTestResults), {
    name: LimsMcpTool.SearchTestResults,
    description:
      'Search test results, optionally filtered by sample ID, status, and/or flag (hi/lo/ok).',
    schema: searchTestResultsSchema,
  }),
  tool(unreachableToolFunc(LimsMcpTool.ListInventoryLowStock), {
    name: LimsMcpTool.ListInventoryLowStock,
    description:
      'List inventory items whose quantity is at or below their minimum quantity.',
    schema: listInventoryLowStockSchema,
  }),
  tool(unreachableToolFunc(LimsMcpTool.GetInventoryItemById), {
    name: LimsMcpTool.GetInventoryItemById,
    description: 'Look up a single inventory item by ID, including its lots.',
    schema: getInventoryItemByIdSchema,
  }),
  tool(unreachableToolFunc(LimsMcpTool.ListPurchaseOrders), {
    name: LimsMcpTool.ListPurchaseOrders,
    description: 'List purchase orders, optionally filtered by status.',
    schema: listPurchaseOrdersSchema,
  }),
  tool(unreachableToolFunc(LimsMcpTool.ListPurchaseOrdersByItem), {
    name: LimsMcpTool.ListPurchaseOrdersByItem,
    description: 'List purchase orders referencing a given inventory item.',
    schema: listPurchaseOrdersByItemSchema,
  }),
];

/**
 * The real execution path for a model-requested tool call, invoked from the
 * `tools` node in `chatbot.graph.ts`. Forwards `userAccessToken` (read from
 * graph state) to `LimsMcpToolsService`, which in turn forwards it to the
 * Go MCP server per the RBAC-forwarding contract in
 * `backend/docs/mcp-server-tools.md`.
 */
export async function dispatchLimsTool(
  limsMcpTools: LimsMcpToolsService,
  name: string,
  args: Record<string, unknown>,
  userAccessToken: string,
): Promise<unknown> {
  switch (name) {
    case LimsMcpTool.GetSampleById:
      return limsMcpTools.getSampleById(
        args as unknown as GetSampleByIdInput,
        userAccessToken,
      );
    case LimsMcpTool.ListSamplesByStatus:
      return limsMcpTools.listSamplesByStatus(
        args as unknown as ListSamplesByStatusInput,
        userAccessToken,
      );
    case LimsMcpTool.ListSamplesByCustodianName:
      return limsMcpTools.listSamplesByCustodianName(
        args as unknown as ListSamplesByCustodianNameInput,
        userAccessToken,
      );
    case LimsMcpTool.SearchTestResults:
      return limsMcpTools.searchTestResults(args, userAccessToken);
    case LimsMcpTool.ListInventoryLowStock:
      return limsMcpTools.listInventoryLowStock(userAccessToken);
    case LimsMcpTool.GetInventoryItemById:
      return limsMcpTools.getInventoryItemById(
        args as unknown as GetInventoryItemByIdInput,
        userAccessToken,
      );
    case LimsMcpTool.ListPurchaseOrders:
      return limsMcpTools.listPurchaseOrders(args, userAccessToken);
    case LimsMcpTool.ListPurchaseOrdersByItem:
      return limsMcpTools.listPurchaseOrdersByItem(
        args as unknown as ListPurchaseOrdersByItemInput,
        userAccessToken,
      );
    default:
      throw new Error(
        `Unknown LIMS MCP tool requested by the model: "${name}"`,
      );
  }
}

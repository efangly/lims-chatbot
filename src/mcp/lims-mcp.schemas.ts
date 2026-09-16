import { z } from 'zod';

/**
 * Zod schemas for the 8 MCP tools' input shapes, matching the TypeScript
 * interfaces in `lims-mcp.types.ts` (and, transitively,
 * `backend/docs/mcp-server-tools.md`) field-for-field. Kept as a separate
 * file rather than folded into `lims-mcp.types.ts` because the `.ts`
 * interfaces there are a hand-copied mirror of the Go-side JSON schemas,
 * while these schemas are LangChain-specific plumbing (they double as the
 * argument validator AND the tool-call description the LLM sees via
 * `tool()`/`DynamicStructuredTool` in `chatbot/graph/chatbot.tools.ts`).
 *
 * Descriptions here intentionally stay terse -- the *rich* domain
 * description (enum meanings, field semantics) already lives server-side in
 * the Go MCP tool's own JSON schema `description` fields, which the LLM
 * receives independently when tools are bound. Duplicating that whole essay
 * here would drift out of sync the same way embedding SQL schema text in
 * the old system prompt did (see decision #7 in the migration plan) -- so
 * these only describe what's needed to keep the LLM from calling the tool
 * with malformed args.
 */

export const getSampleByIdSchema = z.object({
  id: z.string().min(1).describe('Sample ID, e.g. "SMP-2569-00021".'),
});

export const listSamplesByStatusSchema = z.object({
  status: z
    .enum(['pending', 'testing', 'completed', 'transferred'])
    .describe('Sample status to filter by.'),
  olderThanDays: z
    .number()
    .int()
    .positive()
    .optional()
    .describe('Only include samples received more than this many days ago.'),
});

export const listSamplesByCustodianNameSchema = z.object({
  name: z
    .string()
    .min(1)
    .describe('Custodian display name, matched case-insensitively.'),
});

export const searchTestResultsSchema = z.object({
  sampleId: z.string().min(1).optional().describe('Filter by sample ID.'),
  status: z
    .enum(['analyzing', 'pending_verification', 'approved'])
    .optional()
    .describe('Filter by test result status.'),
  flag: z
    .enum(['hi', 'lo', 'ok'])
    .optional()
    .describe(
      'Filter by result flag: hi = above reference range, lo = below, ok = normal.',
    ),
});

export const listInventoryLowStockSchema = z.object({});

export const getInventoryItemByIdSchema = z.object({
  id: z.string().min(1).describe('Inventory item ID, e.g. "INV-0002".'),
});

export const listPurchaseOrdersSchema = z.object({
  status: z
    .enum(['pending_approval', 'sent_to_vendor', 'received', 'cancelled'])
    .optional()
    .describe('Filter by purchase order status.'),
});

export const listPurchaseOrdersByItemSchema = z.object({
  inventoryItemId: z
    .string()
    .min(1)
    .describe('Inventory item ID the purchase orders are for.'),
});

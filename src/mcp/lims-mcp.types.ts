/**
 * Typed contract for the LIMS Go MCP server's tool catalog. Kept in sync by
 * hand with `docs/mcp-server-tools.md` in the `backend` repo (Phase 1) - if
 * that file changes, update this one to match. Field names/casing mirror
 * the JSON schemas documented there exactly (they are what the Go MCP
 * server actually serializes onto the wire).
 */

// --- Enums (spelled out as string literal unions, matching the Go handlers'
// documented enum meanings 1:1) ---

export type SampleType =
  'blood' | 'urine' | 'water' | 'tissue' | 'food' | 'serum';

export type SampleStatus = 'pending' | 'testing' | 'completed' | 'transferred';

export type TestResultFlag = 'hi' | 'lo' | 'ok';

export type TestResultStatus =
  'analyzing' | 'pending_verification' | 'approved';

export type PurchaseOrderStatus =
  'pending_approval' | 'sent_to_vendor' | 'received' | 'cancelled';

// --- Domain objects ---

export interface Sample {
  id: string;
  name: string;
  type: SampleType;
  status: SampleStatus;
  custodianUserId: number;
  custodianName?: string;
  locationId?: string;
  receivedAt: string; // RFC3339
  /** Only present when `listSamplesByStatus` was called with `olderThanDays`. */
  pendingDays?: number;
  barcodeId?: string;
  description?: string;
}

export interface TestResult {
  id: string;
  sampleId: string;
  testName: string;
  analyst: string;
  result: string;
  flag: TestResultFlag;
  refRange: string;
  status: TestResultStatus;
}

export interface InventoryLot {
  id: string;
  lotNo: string;
  quantity: number;
  expireDate?: string; // RFC3339
}

export interface InventoryItem {
  id: string;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  minQuantity: number;
  maxQuantity: number;
  /** `quantity <= minQuantity`, computed by the Go handler. */
  belowMin: boolean;
  defaultVendor?: string;
  manufacturer?: string;
  custodianUserId: number;
  earliestExpireDate?: string; // RFC3339 date
  lotCount: number;
  /** Only populated by `getInventoryItemById`. */
  lots?: InventoryLot[];
}

export interface PurchaseOrder {
  id: string;
  itemId: string;
  quantity: number;
  vendor: string;
  orderDate: string; // RFC3339
  status: PurchaseOrderStatus;
}

// --- Per-tool input/output shapes ---

export interface GetSampleByIdInput {
  id: string;
}

export interface ListSamplesByStatusInput {
  status: SampleStatus;
  olderThanDays?: number;
}

export interface ListSamplesByCustodianNameInput {
  name: string;
}

export interface ListSamplesOutput {
  samples: Sample[];
  count: number;
}

export interface SearchTestResultsInput {
  sampleId?: string;
  status?: TestResultStatus;
  flag?: TestResultFlag;
}

export interface SearchTestResultsOutput {
  results: TestResult[];
  count: number;
}

// listInventoryLowStock takes no input.
export type ListInventoryLowStockInput = Record<string, never>;

export interface ListInventoryLowStockOutput {
  items: InventoryItem[];
  count: number;
}

export interface GetInventoryItemByIdInput {
  id: string;
}

export interface ListPurchaseOrdersInput {
  status?: PurchaseOrderStatus;
}

export interface ListPurchaseOrdersByItemInput {
  inventoryItemId: string;
}

export interface ListPurchaseOrdersOutput {
  orders: PurchaseOrder[];
  count: number;
}

/**
 * Tool names exactly as registered on the Go MCP server - use this instead
 * of hand-typed string literals so a typo fails at compile time.
 */
export const LimsMcpTool = {
  GetSampleById: 'getSampleById',
  ListSamplesByStatus: 'listSamplesByStatus',
  ListSamplesByCustodianName: 'listSamplesByCustodianName',
  SearchTestResults: 'searchTestResults',
  ListInventoryLowStock: 'listInventoryLowStock',
  GetInventoryItemById: 'getInventoryItemById',
  ListPurchaseOrders: 'listPurchaseOrders',
  ListPurchaseOrdersByItem: 'listPurchaseOrdersByItem',
} as const;

export type LimsMcpToolName = (typeof LimsMcpTool)[keyof typeof LimsMcpTool];

import { IMcpClient } from './mcp-client.interface';
import { LimsMcpToolsService } from './lims-mcp-tools.service';
import { McpToolError } from './mcp-tool.error';
import { LimsMcpTool, Sample } from './lims-mcp.types';

const mockListTools = jest.fn();
const mockCallTool = jest.fn();

describe('LimsMcpToolsService', () => {
  let mcp: IMcpClient;
  let service: LimsMcpToolsService;

  const sample: Sample = {
    id: 'SMP-2569-00021',
    name: 'sample-name',
    type: 'blood',
    status: 'pending',
    custodianUserId: 7,
    custodianName: 'วิภา สายใจ',
    receivedAt: '2026-09-01T00:00:00Z',
    pendingDays: 15,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mcp = { listTools: mockListTools, callTool: mockCallTool };
    service = new LimsMcpToolsService(mcp);
  });

  it('returns structuredContent typed as the tool output on success', async () => {
    mockCallTool.mockResolvedValue({
      content: [{ type: 'text', text: JSON.stringify(sample) }],
      structuredContent: sample as unknown as Record<string, unknown>,
    });

    const result = await service.getSampleById({ id: sample.id }, 'jwt');

    expect(result).toEqual(sample);
    expect(mockCallTool).toHaveBeenCalledWith(
      LimsMcpTool.GetSampleById,
      { id: sample.id },
      'jwt',
    );
  });

  it('falls back to parsing text content when structuredContent is absent', async () => {
    mockCallTool.mockResolvedValue({
      content: [{ type: 'text', text: JSON.stringify(sample) }],
    });

    const result = await service.getSampleById({ id: sample.id }, 'jwt');

    expect(result).toEqual(sample);
  });

  it('throws McpToolError with the handler message when isError is true', async () => {
    mockCallTool.mockResolvedValue({
      isError: true,
      content: [{ type: 'text', text: 'sample "SMP-404" not found' }],
    });

    await expect(
      service.getSampleById({ id: 'SMP-404' }, 'jwt'),
    ).rejects.toThrow(McpToolError);
    await expect(
      service.getSampleById({ id: 'SMP-404' }, 'jwt'),
    ).rejects.toThrow('sample "SMP-404" not found');
  });

  it('passes olderThanDays through on listSamplesByStatus', async () => {
    mockCallTool.mockResolvedValue({
      content: [],
      structuredContent: { samples: [sample], count: 1 },
    });

    const result = await service.listSamplesByStatus(
      { status: 'pending', olderThanDays: 7 },
      'jwt',
    );

    expect(result.count).toBe(1);
    expect(mockCallTool).toHaveBeenCalledWith(
      LimsMcpTool.ListSamplesByStatus,
      { status: 'pending', olderThanDays: 7 },
      'jwt',
    );
  });

  it('calls listInventoryLowStock with no arguments', async () => {
    mockCallTool.mockResolvedValue({
      content: [],
      structuredContent: { items: [], count: 0 },
    });

    await service.listInventoryLowStock('jwt');

    expect(mockCallTool).toHaveBeenCalledWith(
      LimsMcpTool.ListInventoryLowStock,
      {},
      'jwt',
    );
  });

  it('throws McpToolError when neither structuredContent nor text content is present', async () => {
    mockCallTool.mockResolvedValue({ content: [] });

    await expect(service.getSampleById({ id: 'SMP-1' }, 'jwt')).rejects.toThrow(
      McpToolError,
    );
  });
});

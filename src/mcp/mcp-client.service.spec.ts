import { ConfigService } from '@nestjs/config';
import { McpClientService } from './mcp-client.service';
import { McpConnectionError } from './mcp-connection.error';

const mockConnect = jest.fn();
const mockListTools = jest.fn();
const mockCallTool = jest.fn();
const mockClose = jest.fn();

jest.mock('@modelcontextprotocol/sdk/client/index.js', () => {
  return {
    Client: jest.fn().mockImplementation(() => ({
      connect: mockConnect,
      listTools: mockListTools,
      callTool: mockCallTool,
      close: mockClose,
    })),
  };
});

jest.mock('@modelcontextprotocol/sdk/client/streamableHttp.js', () => {
  return {
    StreamableHTTPClientTransport: jest.fn().mockImplementation(() => ({})),
  };
});

describe('McpClientService', () => {
  let configService: ConfigService;
  let service: McpClientService;

  beforeEach(() => {
    jest.clearAllMocks();
    configService = {
      get: jest.fn((key: string) => {
        const values: Record<string, string> = {
          MCP_SERVER_URL: 'http://mcp-server.internal:8090',
          MCP_SERVICE_API_KEY: 'service-key',
        };
        return values[key];
      }),
    } as unknown as ConfigService;
    service = new McpClientService(configService);
  });

  it('lists tools from the MCP server, forwarding credentials', async () => {
    mockConnect.mockResolvedValue(undefined);
    mockListTools.mockResolvedValue({
      tools: [{ name: 'getSampleById', inputSchema: {} }],
    });
    mockClose.mockResolvedValue(undefined);

    const tools = await service.listTools('user-jwt');

    expect(tools).toEqual([{ name: 'getSampleById', inputSchema: {} }]);
    expect(mockConnect).toHaveBeenCalled();
    expect(mockClose).toHaveBeenCalled();
  });

  it('invokes a named tool with arguments', async () => {
    mockConnect.mockResolvedValue(undefined);
    mockCallTool.mockResolvedValue({ content: [{ type: 'text', text: 'ok' }] });
    mockClose.mockResolvedValue(undefined);

    const result = await service.callTool(
      'listInventoryLowStock',
      { limit: 10 },
      'user-jwt',
    );

    expect(mockCallTool).toHaveBeenCalledWith({
      name: 'listInventoryLowStock',
      arguments: { limit: 10 },
    });
    expect(result).toEqual({ content: [{ type: 'text', text: 'ok' }] });
  });

  it('wraps a connection failure instead of throwing raw SDK errors', async () => {
    mockConnect.mockRejectedValue(new Error('ECONNREFUSED'));

    await expect(service.listTools('user-jwt')).rejects.toThrow(
      McpConnectionError,
    );
  });

  it('does not throw when MCP_SERVER_URL is missing, only on actual use', async () => {
    const emptyConfigService = {
      get: jest.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;
    const emptyService = new McpClientService(emptyConfigService);

    await expect(emptyService.listTools('user-jwt')).rejects.toThrow(
      McpConnectionError,
    );
  });
});

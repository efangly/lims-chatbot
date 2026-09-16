import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { IMcpClient, McpTool, McpToolCallResult } from './mcp-client.interface';
import { McpConnectionError } from './mcp-connection.error';

/**
 * Wraps a Streamable HTTP MCP client connected to the Go-hosted MCP server
 * (`MCP_SERVER_URL`).
 *
 * Design decision -- explicit token argument over Scope.REQUEST:
 * Rather than making this service (and everything that injects it)
 * request-scoped, each public method takes the end user's access token as
 * an explicit argument. Reasons:
 *   1. Scope.REQUEST propagates up the whole injection graph (every module
 *      that transitively depends on this service becomes request-scoped
 *      too), which hurts performance (new instances per request) and makes
 *      unit testing more awkward.
 *   2. The credential this class needs is a single string that the calling
 *      code (a controller/guard, or later the LangGraph tool-execution
 *      node) already has on hand from `request.user`/`request.headers`.
 *      Passing it explicitly keeps this service a plain singleton with a
 *      narrow, easily-mockable interface (`IMcpClient`).
 *
 * Connection strategy -- connect-on-first-use, no persistent long-lived
 * connection: since headers (specifically the forwarded user JWT) can
 * differ per call, and the real MCP server does not exist yet in this
 * environment, each call opens a short-lived transport/client pair scoped
 * to that single request, and closes it afterwards. This also means an
 * unreachable MCP server at Nest boot time cannot crash the app -- nothing
 * connects until a tool is actually invoked.
 */
@Injectable()
export class McpClientService implements IMcpClient {
  private readonly logger = new Logger(McpClientService.name);

  constructor(private readonly configService: ConfigService) {}

  async listTools(userAccessToken: string): Promise<McpTool[]> {
    const client = await this.connect(userAccessToken);
    try {
      const result = await client.listTools();
      return result.tools;
    } catch (error) {
      throw this.wrapConnectionError(error);
    } finally {
      await this.safeClose(client);
    }
  }

  async callTool(
    toolName: string,
    args: Record<string, unknown>,
    userAccessToken: string,
  ): Promise<McpToolCallResult> {
    const client = await this.connect(userAccessToken);
    try {
      const result = await client.callTool({ name: toolName, arguments: args });
      return result as McpToolCallResult;
    } catch (error) {
      throw this.wrapConnectionError(error);
    } finally {
      await this.safeClose(client);
    }
  }

  private async connect(userAccessToken: string): Promise<Client> {
    const serverUrl = this.configService.get<string>('MCP_SERVER_URL');
    const serviceApiKey = this.configService.get<string>('MCP_SERVICE_API_KEY');

    if (!serverUrl) {
      throw new McpConnectionError('MCP_SERVER_URL is not configured');
    }

    const transport = new StreamableHTTPClientTransport(new URL(serverUrl), {
      requestInit: {
        headers: {
          'X-Service-Api-Key': serviceApiKey ?? '',
          Authorization: `Bearer ${userAccessToken}`,
        },
      },
    });

    const client = new Client(
      { name: 'lims-chatbot-service', version: '0.0.1' },
      { capabilities: {} },
    );

    try {
      await client.connect(transport);
      return client;
    } catch (error) {
      throw this.wrapConnectionError(error);
    }
  }

  private async safeClose(client: Client): Promise<void> {
    try {
      await client.close();
    } catch (error) {
      this.logger.warn(`Failed to cleanly close MCP client: ${String(error)}`);
    }
  }

  private wrapConnectionError(error: unknown): McpConnectionError {
    this.logger.error(`MCP server call failed: ${String(error)}`);
    return new McpConnectionError('Failed to reach the MCP server', error);
  }
}

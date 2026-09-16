import { Module } from '@nestjs/common';
import { McpClientService } from './mcp-client.service';
import { MCP_CLIENT } from './mcp-client.interface';

@Module({
  providers: [
    McpClientService,
    { provide: MCP_CLIENT, useExisting: McpClientService },
  ],
  exports: [McpClientService, MCP_CLIENT],
})
export class McpModule {}

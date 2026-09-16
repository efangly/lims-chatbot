import { Module } from '@nestjs/common';
import { McpClientService } from './mcp-client.service';
import { MCP_CLIENT } from './mcp-client.interface';
import { LimsMcpToolsService } from './lims-mcp-tools.service';

@Module({
  providers: [
    McpClientService,
    { provide: MCP_CLIENT, useExisting: McpClientService },
    LimsMcpToolsService,
  ],
  exports: [McpClientService, MCP_CLIENT, LimsMcpToolsService],
})
export class McpModule {}

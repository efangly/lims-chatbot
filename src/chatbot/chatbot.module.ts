import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { McpModule } from '../mcp/mcp.module';
import { ChatbotController } from './chatbot.controller';
import { ChatbotService } from './chatbot.service';
import { ChatbotGraphService } from './graph/chatbot.graph';
import { chatbotCheckpointerProvider } from './graph/checkpointer.provider';

@Module({
  imports: [AuthModule, McpModule],
  controllers: [ChatbotController],
  providers: [ChatbotService, ChatbotGraphService, chatbotCheckpointerProvider],
})
export class ChatbotModule {}

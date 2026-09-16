import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule } from './config/config.module';
import { AuthModule } from './auth/auth.module';
import { McpModule } from './mcp/mcp.module';
import { ChatbotModule } from './chatbot/chatbot.module';

@Module({
  imports: [ConfigModule, AuthModule, McpModule, ChatbotModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}

import { Injectable } from '@nestjs/common';
import { ChatbotGraphService } from './graph/chatbot.graph';
import { ChatResponseDto } from './dto/chat-response.dto';

/**
 * Thin orchestration layer between the controller and the compiled
 * LangGraph graph: validates nothing itself (that's the DTO's job via
 * `ValidationPipe`), just times the graph run and maps its result onto
 * `ChatResponseDto`.
 */
@Injectable()
export class ChatbotService {
  constructor(private readonly graph: ChatbotGraphService) {}

  async ask(
    question: string,
    userAccessToken: string,
  ): Promise<ChatResponseDto> {
    const startedAt = Date.now();
    const { answer, toolCalls } = await this.graph.run(
      question,
      userAccessToken,
    );
    const elapsedMs = Date.now() - startedAt;

    return { answer, toolCalls, elapsedMs };
  }
}

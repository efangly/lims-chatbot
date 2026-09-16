import {
  Body,
  Controller,
  Post,
  Req,
  UnauthorizedException,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermission } from '../auth/require-permission.decorator';
import { ChatbotExceptionFilter } from './chatbot-exception.filter';
import { ChatbotService } from './chatbot.service';
import { ChatRequestDto } from './dto/chat-request.dto';
import { ChatSuccessEnvelopeDto } from './dto/chat-response.dto';

/**
 * Internal route path. `POST /chat` here, not `/ai/chat` -- the external
 * gateway path (`/ai/chat`, per the migration plan's Phase 0 k8s findings)
 * is a Phase 5 HTTPRoute/gateway concern, not something this service's
 * routing decides.
 */
@Controller('chat')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@UseFilters(ChatbotExceptionFilter)
export class ChatbotController {
  constructor(private readonly chatbotService: ChatbotService) {}

  @Post()
  @RequirePermission('chatbot:view')
  async chat(
    @Body() body: ChatRequestDto,
    @Req() request: Request,
  ): Promise<ChatSuccessEnvelopeDto> {
    // JwtAuthGuard already verified this header and populated
    // `request.user` from it -- re-extracted here (rather than stashing the
    // raw token on the request in the guard) because forwarding the raw JWT
    // to the MCP server is a chatbot/MCP-client concern specific to this
    // route, not something every guarded route in this service needs.
    const userAccessToken = this.extractBearerToken(request);

    const data = await this.chatbotService.ask(body.question, userAccessToken);
    return { success: true, data };
  }

  private extractBearerToken(request: Request): string {
    const header = request.headers.authorization;
    const [type, token] = header?.split(' ') ?? [];
    if (type !== 'Bearer' || !token) {
      // Should be unreachable -- JwtAuthGuard runs first and would have
      // already rejected the request -- but fail closed rather than
      // forwarding an empty credential to the MCP server.
      throw new UnauthorizedException('Missing bearer token');
    }
    return token;
  }
}

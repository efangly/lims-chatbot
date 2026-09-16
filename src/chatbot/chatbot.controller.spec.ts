import 'reflect-metadata';
import { UnauthorizedException } from '@nestjs/common';
import {
  EXCEPTION_FILTERS_METADATA,
  GUARDS_METADATA,
} from '@nestjs/common/constants';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { PERMISSION_KEY } from '../auth/require-permission.decorator';
import { ChatbotController } from './chatbot.controller';
import { ChatbotExceptionFilter } from './chatbot-exception.filter';
import { ChatbotService } from './chatbot.service';
import { ChatRequestDto } from './dto/chat-request.dto';

describe('ChatbotController', () => {
  it('is guarded by JwtAuthGuard then PermissionsGuard', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      ChatbotController,
    ) as unknown[];
    expect(guards).toEqual([JwtAuthGuard, PermissionsGuard]);
  });

  it('is wrapped by ChatbotExceptionFilter', () => {
    const filters = Reflect.getMetadata(
      EXCEPTION_FILTERS_METADATA,
      ChatbotController,
    ) as unknown[];
    expect(filters).toEqual([ChatbotExceptionFilter]);
  });

  it('requires the chatbot:view permission on the chat handler', () => {
    // eslint-disable-next-line @typescript-eslint/unbound-method -- passed as a metadata key to Reflect.getMetadata, never called unbound.
    const chatHandler = ChatbotController.prototype.chat;
    const permission = Reflect.getMetadata(
      PERMISSION_KEY,
      chatHandler,
    ) as string;
    expect(permission).toBe('chatbot:view');
  });

  it('forwards the question + bearer token to ChatbotService, wrapped in a success envelope', async () => {
    const ask = jest
      .fn()
      .mockResolvedValue({ answer: 'a', toolCalls: [], elapsedMs: 10 });
    const chatbotService = { ask } as unknown as ChatbotService;
    const controller = new ChatbotController(chatbotService);
    const request = {
      headers: { authorization: 'Bearer abc123' },
    } as unknown as Request;
    const body: ChatRequestDto = { question: 'q' };

    const response = await controller.chat(body, request);

    expect(ask).toHaveBeenCalledWith('q', 'abc123');
    expect(response).toEqual({
      success: true,
      data: { answer: 'a', toolCalls: [], elapsedMs: 10 },
    });
  });

  it('fails closed with UnauthorizedException if no bearer token reaches the handler', async () => {
    const ask = jest.fn();
    const chatbotService = { ask } as unknown as ChatbotService;
    const controller = new ChatbotController(chatbotService);
    const request = { headers: {} } as unknown as Request;
    const body: ChatRequestDto = { question: 'q' };

    await expect(controller.chat(body, request)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(ask).not.toHaveBeenCalled();
  });
});

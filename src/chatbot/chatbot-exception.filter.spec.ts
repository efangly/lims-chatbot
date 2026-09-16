import {
  ArgumentsHost,
  BadRequestException,
  ForbiddenException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import { McpConnectionError } from '../mcp/mcp-connection.error';
import { McpToolError } from '../mcp/mcp-tool.error';
import { ChatbotExceptionFilter } from './chatbot-exception.filter';

interface ErrorEnvelope {
  success: false;
  error: { code: string; message: string };
}

interface MockHost {
  host: ArgumentsHost;
  status: jest.Mock;
  json: jest.Mock;
}

function buildHost(): MockHost {
  const json: jest.Mock = jest.fn();
  const status: jest.Mock = jest.fn().mockReturnValue({ json });
  const response = { status } as unknown as Response;
  const host = {
    switchToHttp: () => ({ getResponse: () => response }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

/** Pulls the JSON body the filter sent, typed, instead of nesting `expect.objectContaining` (which types as `any` and trips `no-unsafe-assignment` when nested). */
function sentBody(json: jest.Mock): ErrorEnvelope {
  const calls = json.mock.calls as unknown[][];
  return calls[0][0] as ErrorEnvelope;
}

describe('ChatbotExceptionFilter', () => {
  let filter: ChatbotExceptionFilter;

  beforeEach(() => {
    filter = new ChatbotExceptionFilter();
  });

  it('maps McpConnectionError to 503 assistant_unavailable (replaces the old 404 meaning)', () => {
    const { host, status, json } = buildHost();

    filter.catch(new McpConnectionError('MCP server unreachable'), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    const body = sentBody(json);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('assistant_unavailable');
  });

  it('maps McpToolError to 502 assistant_partial_failure', () => {
    const { host, status, json } = buildHost();

    filter.catch(new McpToolError('getSampleById', 'sample not found'), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.BAD_GATEWAY);
    const body = sentBody(json);
    expect(body.error.code).toBe('assistant_partial_failure');
    expect(body.error.message).toContain('sample not found');
  });

  it('maps BadRequestException (ValidationPipe) to 400 validation_failed', () => {
    const { host, status, json } = buildHost();

    filter.catch(new BadRequestException(['question must not be empty']), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(sentBody(json).error.code).toBe('validation_failed');
  });

  it('maps ForbiddenException (missing permission) to 403 http_error', () => {
    const { host, status, json } = buildHost();

    filter.catch(new ForbiddenException('missing chatbot:view'), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.FORBIDDEN);
    expect(sentBody(json).error.code).toBe('http_error');
  });

  it('maps unknown/unexpected errors to 500 internal_error', () => {
    const { host, status, json } = buildHost();

    filter.catch(new Error('anthropic api boom'), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(sentBody(json).error.code).toBe('internal_error');
  });
});

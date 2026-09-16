import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';
import { McpConnectionError } from '../mcp/mcp-connection.error';
import { McpToolError } from '../mcp/mcp-tool.error';

interface ErrorEnvelope {
  success: false;
  error: { code: string; message: string };
}

/**
 * Maps chatbot-flow errors to HTTP status + a `{ success, error }` envelope
 * (migration plan decision #11), replacing the old Go backend's overloaded
 * use of HTTP 404 to mean "the whole chatbot feature is unavailable"
 * (`docs/chatbot-frontend-integration.md` section 3 -- that meaning existed
 * because Oracle might not be reachable at Go process start; there is no
 * equivalent "optional mount" concept here, so 404 goes back to meaning
 * "route not found").
 *
 * Mapping:
 *  - `McpConnectionError` (MCP server unreachable / transport failure) ->
 *    503 `assistant_unavailable`. This is the direct replacement for the
 *    old 404 meaning -- frontend should treat 503 from this endpoint the
 *    way it used to treat 404 (hide/disable the chatbot UI). Documented
 *    again in `docs/future-extensions.md` and the README.
 *  - `McpToolError` escaping all the way to the controller (normally the
 *    graph's `tools` node catches these and feeds the message back to the
 *    LLM so it can self-correct -- see `graph/chatbot.graph.ts` -- so
 *    reaching here means the model itself surfaced/re-threw one, or a
 *    programming error let it slip through) -> 502
 *    `assistant_partial_failure`: the assistant reached a real backend, but
 *    a specific lookup failed in a way nothing could recover from.
 *  - Anything else thrown while running the graph (Anthropic API errors,
 *    timeouts, programming errors) -> 500 `internal_error`.
 *  - Nest's own `HttpException` (ValidationPipe's 400s, guard 401/403s,
 *    etc.) pass through with their original status, re-wrapped in the same
 *    envelope shape so the frontend only has to handle one error shape for
 *    this endpoint (loosely mirrors the old Go API's
 *    `{ success, error: { code, message } }` shape from
 *    `docs/chatbot-frontend-integration.md` section 3, though the exact
 *    `code` values are new).
 */
@Catch()
export class ChatbotExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ChatbotExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const { status, body } = this.mapException(exception);

    // eslint-disable-next-line @typescript-eslint/no-unsafe-enum-comparison -- `status` is a plain number (see mapException's return type), HttpStatus.INTERNAL_SERVER_ERROR is its numeric value (500).
    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `Chatbot request failed: ${body.error.message}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    response.status(status).json(body);
  }

  private mapException(exception: unknown): {
    status: number;
    body: ErrorEnvelope;
  } {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      return {
        status,
        body: {
          success: false,
          error: {
            code: this.codeForStatus(status),
            message: this.extractHttpExceptionMessage(
              exception.getResponse(),
              exception.message,
            ),
          },
        },
      };
    }

    if (exception instanceof McpConnectionError) {
      return {
        status: HttpStatus.SERVICE_UNAVAILABLE,
        body: {
          success: false,
          error: {
            code: 'assistant_unavailable',
            message:
              'ระบบผู้ช่วยไม่พร้อมใช้งานชั่วคราว กรุณาลองใหม่อีกครั้งภายหลัง',
          },
        },
      };
    }

    if (exception instanceof McpToolError) {
      return {
        status: HttpStatus.BAD_GATEWAY,
        body: {
          success: false,
          error: {
            code: 'assistant_partial_failure',
            message: `ตอบไม่สำเร็จ: ${exception.message}`,
          },
        },
      };
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: {
        success: false,
        error: {
          code: 'internal_error',
          message: 'ตอบไม่สำเร็จ ลองถามใหม่อีกครั้ง',
        },
      },
    };
  }

  private extractHttpExceptionMessage(
    responseBody: unknown,
    fallback: string,
  ): string {
    if (typeof responseBody === 'string') return responseBody;
    if (
      responseBody &&
      typeof responseBody === 'object' &&
      'message' in responseBody
    ) {
      const message = responseBody.message;
      if (typeof message === 'string') return message;
      if (Array.isArray(message)) return message.join('; ');
    }
    return fallback;
  }

  private codeForStatus(status: number): string {
    switch (status) {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-enum-comparison -- `status` is a plain number pulled off HttpException.getStatus(), compared against HttpStatus's numeric value.
      case HttpStatus.BAD_REQUEST:
        return 'validation_failed';
      default:
        return 'http_error';
    }
  }
}

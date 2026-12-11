import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatAnthropic } from '@langchain/anthropic';
import { ChatOpenAI } from '@langchain/openai';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import {
  AIMessage,
  BaseMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
  isAIMessage,
} from '@langchain/core/messages';
import {
  END,
  START,
  StateGraph,
  type BaseCheckpointSaver,
} from '@langchain/langgraph';
import { randomUUID } from 'crypto';
import { LimsMcpToolsService } from '../../mcp/lims-mcp-tools.service';
import { McpToolError } from '../../mcp/mcp-tool.error';
import {
  ChatToolCallRecord,
  ChatbotState,
  ChatbotStateType,
} from './chatbot.state';
import { dispatchLimsTool, limsTools } from './chatbot.tools';
import { CHATBOT_CHECKPOINTER } from './checkpointer.provider';
import { CHATBOT_SYSTEM_PROMPT } from './system-prompt';

/**
 * ReAct loop cap (migration plan decision #5): generalizes the old Go
 * backend's manual tool-use loop, which capped at 5 turns. One "turn" here
 * is one run of the `agent` node (one LLM call); each turn may trigger zero
 * or more MCP tool calls before looping back. This exists purely to bound
 * LLM spend if the model gets stuck wanting to call tools forever
 * -- normal single/double-tool-call questions (see
 * docs/chatbot-acceptance-checklist.md's 6 scenarios) finish in 2 turns
 * (one tool-call turn, one final-answer turn).
 */
export const MAX_AGENT_ITERATIONS = 5;

const FALLBACK_ANSWER =
  'ขอโทษค่ะ ไม่สามารถสรุปคำตอบได้ในขณะนี้ (ใช้เครื่องมือค้นข้อมูลครบจำนวนครั้งสูงสุดแล้ว) กรุณาลองถามใหม่อีกครั้ง หรือปรับคำถามให้ชัดเจนขึ้น';

export interface ChatbotGraphResult {
  answer: string;
  toolCalls: ChatToolCallRecord[];
}

/**
 * Builds and compiles the LangGraph `StateGraph` once (this service is a
 * singleton NestJS provider) and exposes a single `run()` entry point per
 * chat request.
 *
 * EXTENSION POINTS (see docs/future-extensions.md for the full writeup):
 *  - RAG retrieval: add a `retrieve` node and wire it as
 *    `.addEdge(START, "retrieve").addEdge("retrieve", "agent")` (replacing
 *    the current `.addEdge(START, "agent")` below), populating
 *    `state.retrievedContext` from a vector store. The `agent` node would
 *    then fold `state.retrievedContext` into the messages it sends the
 *    model. No other node needs to change.
 *  - Persistent conversation memory: swap the checkpointer produced by
 *    `checkpointer.provider.ts` for a durable one, and pass a stable
 *    `thread_id` (derived from `sessionId`/`threadId`) into `run()`'s
 *    `invoke` config instead of the fresh `randomUUID()` used today for
 *    this single-turn endpoint.
 */
@Injectable()
export class ChatbotGraphService {
  private readonly graph: ReturnType<ChatbotGraphService['buildGraph']>;

  constructor(
    private readonly configService: ConfigService,
    private readonly limsMcpTools: LimsMcpToolsService,
    @Inject(CHATBOT_CHECKPOINTER)
    private readonly checkpointer: BaseCheckpointSaver,
  ) {
    this.graph = this.buildGraph();
  }

  /**
   * Runs one single-turn question through the graph and returns the final
   * answer plus tool-call provenance. A fresh `thread_id` is generated per
   * call since this endpoint has no multi-turn memory yet (matching the old
   * Go backend's single-turn behavior) -- see the class doc comment for how
   * a future persistent-memory phase would instead reuse a caller-supplied
   * session/thread id here.
   */
  async run(
    question: string,
    userAccessToken: string,
  ): Promise<ChatbotGraphResult> {
    const threadId = randomUUID();

    const result = await this.graph.invoke(
      {
        messages: [new HumanMessage(question)],
        question,
        userAccessToken,
      },
      { configurable: { thread_id: threadId } },
    );

    return { answer: result.answer, toolCalls: result.toolCalls };
  }

  private createModel(): BaseChatModel {
    const modelName = this.configService.get<string>('CHATBOT_MODEL');
    if (this.configService.get<string>('LLM_PROVIDER') === 'lmstudio') {
      return new ChatOpenAI({
        apiKey: this.configService.get<string>('LMSTUDIO_API_KEY'),
        model: modelName,
        temperature: 0,
        configuration: {
          baseURL: this.configService.get<string>('LMSTUDIO_BASE_URL'),
        },
      });
    }
    return new ChatAnthropic({
      apiKey: this.configService.get<string>('ANTHROPIC_API_KEY'),
      model: modelName,
      // No `temperature`: the Anthropic API rejects it for current models
      // ("temperature: Extra inputs are not permitted").
    });
  }

  private buildGraph() {
    const model = this.createModel().bindTools!(limsTools);

    const agentNode = async (
      state: ChatbotStateType,
    ): Promise<Partial<ChatbotStateType>> => {
      const response = await model.invoke([
        new SystemMessage(CHATBOT_SYSTEM_PROMPT),
        ...state.messages,
      ]);
      return {
        messages: [response],
        iterations: state.iterations + 1,
      };
    };

    const toolsNode = async (
      state: ChatbotStateType,
    ): Promise<Partial<ChatbotStateType>> => {
      const lastMessage = state.messages[state.messages.length - 1];
      const toolCalls =
        isAIMessage(lastMessage) && lastMessage.tool_calls
          ? lastMessage.tool_calls
          : [];

      const toolMessages: ToolMessage[] = [];
      const callRecords: ChatToolCallRecord[] = [];

      for (const call of toolCalls) {
        callRecords.push({ tool: call.name, args: call.args });

        try {
          const output = await dispatchLimsTool(
            this.limsMcpTools,
            call.name,
            call.args,
            state.userAccessToken,
          );
          toolMessages.push(
            new ToolMessage({
              content: JSON.stringify(output),
              tool_call_id: call.id ?? '',
              name: call.name,
            }),
          );
        } catch (error) {
          if (error instanceof McpToolError) {
            // Tool-level failure (bad input, not found, permission denied) -
            // feed the message back to the model so it can self-correct
            // (e.g. re-ask with a valid enum value) instead of failing the
            // whole request. See src/mcp/README notes on McpToolError vs
            // McpConnectionError.
            toolMessages.push(
              new ToolMessage({
                content: `Error: ${error.message}`,
                tool_call_id: call.id ?? '',
                name: call.name,
              }),
            );
            continue;
          }
          // McpConnectionError (MCP server unreachable) or anything
          // unexpected: not recoverable by the model, propagate out of the
          // graph so ChatbotService/the exception filter can map it to a
          // 503 "assistant unavailable" response.
          throw error;
        }
      }

      return { messages: toolMessages, toolCalls: callRecords };
    };

    const finalizeNode = (
      state: ChatbotStateType,
    ): Partial<ChatbotStateType> => {
      const lastAiMessage = [...state.messages]
        .reverse()
        .find((message): message is AIMessage => isAIMessage(message));

      const hitIterationCap =
        state.iterations >= MAX_AGENT_ITERATIONS &&
        (lastAiMessage?.tool_calls?.length ?? 0) > 0;

      if (hitIterationCap) {
        return { answer: FALLBACK_ANSWER };
      }

      const text = extractAnswerText(lastAiMessage);
      return { answer: text.length > 0 ? text : FALLBACK_ANSWER };
    };

    const shouldContinue = (state: ChatbotStateType): 'tools' | 'finalize' => {
      const lastMessage = state.messages[state.messages.length - 1];
      const wantsToolCall =
        isAIMessage(lastMessage) && (lastMessage.tool_calls?.length ?? 0) > 0;

      if (!wantsToolCall) return 'finalize';
      if (state.iterations >= MAX_AGENT_ITERATIONS) return 'finalize';
      return 'tools';
    };

    return new StateGraph(ChatbotState)
      .addNode('agent', agentNode)
      .addNode('tools', toolsNode)
      .addNode('finalize', finalizeNode)
      .addEdge(START, 'agent')
      .addConditionalEdges('agent', shouldContinue, {
        tools: 'tools',
        finalize: 'finalize',
      })
      .addEdge('tools', 'agent')
      .addEdge('finalize', END)
      .compile({ checkpointer: this.checkpointer });
  }
}

function extractAnswerText(message: BaseMessage | undefined): string {
  if (!message) return '';
  const { content } = message;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .filter(
        (block): block is { type: string; text: string } =>
          typeof block === 'object' &&
          block !== null &&
          'type' in block &&
          (block as { type: unknown }).type === 'text' &&
          typeof (block as { text: unknown }).text === 'string',
      )
      .map((block) => block.text)
      .join('\n')
      .trim();
  }
  return '';
}

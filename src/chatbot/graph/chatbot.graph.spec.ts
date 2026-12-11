import { ConfigService } from '@nestjs/config';
import { AIMessage } from '@langchain/core/messages';
import { MemorySaver } from '@langchain/langgraph';
import { LimsMcpToolsService } from '../../mcp/lims-mcp-tools.service';
import { LimsMcpTool } from '../../mcp/lims-mcp.types';
import { ChatAnthropic } from '@langchain/anthropic';
import { ChatOpenAI } from '@langchain/openai';
import { ChatbotGraphService, MAX_AGENT_ITERATIONS } from './chatbot.graph';

const mockInvoke = jest.fn();
const mockBindTools = jest.fn();

// `ChatbotGraphService` builds a real `ChatOpenAI` instance at
// construction time (`buildGraph()` runs in the constructor) - mock the
// whole package so no real LLM calls happen in tests (there is no
// API key in this environment), and so we control exactly what the "model"
// returns on each `agent` node run to exercise the ReAct loop.
jest.mock('@langchain/openai', () => ({
  ChatOpenAI: jest.fn().mockImplementation(() => ({
    bindTools: mockBindTools,
  })),
}));
jest.mock('@langchain/anthropic', () => ({
  ChatAnthropic: jest.fn().mockImplementation(() => ({
    bindTools: mockBindTools,
  })),
}));

describe('ChatbotGraphService', () => {
  let configService: ConfigService;
  let limsMcpTools: LimsMcpToolsService;

  beforeEach(() => {
    jest.clearAllMocks();
    mockBindTools.mockReturnValue({ invoke: mockInvoke });
    configService = {
      get: jest.fn().mockReturnValue('test-value'),
    } as unknown as ConfigService;
    limsMcpTools = {} as unknown as LimsMcpToolsService;
  });

  function buildService(): ChatbotGraphService {
    return new ChatbotGraphService(
      configService,
      limsMcpTools,
      new MemorySaver(),
    );
  }

  it.each([
    ['anthropic', ChatAnthropic, ChatOpenAI],
    ['lmstudio', ChatOpenAI, ChatAnthropic],
  ])(
    'LLM_PROVIDER=%s builds only the matching chat model',
    (provider, used, unused) => {
      (configService.get as jest.Mock).mockImplementation((key: string) =>
        key === 'LLM_PROVIDER' ? provider : 'test-value',
      );
      buildService();
      expect(used).toHaveBeenCalledTimes(1);
      expect(unused).not.toHaveBeenCalled();
    },
  );

  it('runs the agent -> tools -> agent loop once and returns the final answer + tool-call provenance', async () => {
    const toolCallMessage = new AIMessage({
      content: '',
      tool_calls: [
        {
          name: LimsMcpTool.ListSamplesByStatus,
          args: { status: 'pending', olderThanDays: 7 },
          id: 'call_1',
        },
      ],
    });
    const finalMessage = new AIMessage('มี 2 sample ที่ค้างเกิน 7 วัน');
    mockInvoke
      .mockResolvedValueOnce(toolCallMessage)
      .mockResolvedValueOnce(finalMessage);

    (
      limsMcpTools as unknown as {
        listSamplesByStatus: jest.Mock;
      }
    ).listSamplesByStatus = jest
      .fn()
      .mockResolvedValue({ samples: [], count: 0 });

    const service = buildService();
    const result = await service.run('มี sample อะไรบ้างที่ค้าง', 'user-jwt');

    expect(result.answer).toBe('มี 2 sample ที่ค้างเกิน 7 วัน');
    expect(result.toolCalls).toEqual([
      {
        tool: LimsMcpTool.ListSamplesByStatus,
        args: { status: 'pending', olderThanDays: 7 },
      },
    ]);
    expect(
      (limsMcpTools as unknown as { listSamplesByStatus: jest.Mock })
        .listSamplesByStatus,
    ).toHaveBeenCalledWith({ status: 'pending', olderThanDays: 7 }, 'user-jwt');
    // agent ran twice: once to decide to call the tool, once to produce the
    // final answer after seeing the tool result.
    expect(mockInvoke).toHaveBeenCalledTimes(2);
  });

  it('caps the loop at MAX_AGENT_ITERATIONS and returns a fallback answer if the model keeps requesting tools', async () => {
    mockInvoke.mockImplementation(() =>
      Promise.resolve(
        new AIMessage({
          content: '',
          tool_calls: [
            {
              name: LimsMcpTool.ListInventoryLowStock,
              args: {},
              id: 'call_loop',
            },
          ],
        }),
      ),
    );
    (
      limsMcpTools as unknown as {
        listInventoryLowStock: jest.Mock;
      }
    ).listInventoryLowStock = jest
      .fn()
      .mockResolvedValue({ items: [], count: 0 });

    const service = buildService();
    const result = await service.run('คำถามที่ทำให้วนลูป', 'user-jwt');

    // Exactly MAX_AGENT_ITERATIONS agent turns, never more - the cap must
    // stop the loop even though the model never stops asking for tools.
    expect(mockInvoke).toHaveBeenCalledTimes(MAX_AGENT_ITERATIONS);
    expect(result.answer.length).toBeGreaterThan(0);
    expect(result.answer).toContain('ขอโทษ');
  });
});

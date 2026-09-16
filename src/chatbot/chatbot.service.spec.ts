import { ChatbotService } from './chatbot.service';
import { ChatbotGraphService } from './graph/chatbot.graph';

describe('ChatbotService', () => {
  it('maps the graph result into the response DTO with elapsed time', async () => {
    const run = jest.fn().mockResolvedValue({
      answer: 'answer text',
      toolCalls: [{ tool: 'getSampleById', args: { id: 'SMP-1' } }],
    });
    const graph = { run } as unknown as ChatbotGraphService;

    const service = new ChatbotService(graph);
    const result = await service.ask('question', 'jwt');

    expect(result.answer).toBe('answer text');
    expect(result.toolCalls).toEqual([
      { tool: 'getSampleById', args: { id: 'SMP-1' } },
    ]);
    expect(typeof result.elapsedMs).toBe('number');
    expect(result.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(run).toHaveBeenCalledWith('question', 'jwt');
  });
});

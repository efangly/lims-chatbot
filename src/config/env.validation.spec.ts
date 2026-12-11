import { validate } from './env.validation';

const base = {
  JWT_ACCESS_SECRET: 'secret',
  MCP_SERVER_URL: 'http://mcp:8090',
  MCP_SERVICE_API_KEY: 'key',
  CHATBOT_MODEL: 'model',
};

describe('env validation LLM_PROVIDER', () => {
  it('defaults to anthropic and requires ANTHROPIC_API_KEY', () => {
    expect(() => validate(base)).toThrow(/ANTHROPIC_API_KEY/);
    expect(validate({ ...base, ANTHROPIC_API_KEY: 'k' }).LLM_PROVIDER).toBe(
      'anthropic',
    );
  });

  it('lmstudio requires a valid LMSTUDIO_BASE_URL but no Anthropic key', () => {
    const lm = { ...base, LLM_PROVIDER: 'lmstudio' };
    expect(() => validate(lm)).toThrow(/LMSTUDIO_BASE_URL/);
    expect(
      validate({ ...lm, LMSTUDIO_BASE_URL: 'http://h:1234/v1' }).LLM_PROVIDER,
    ).toBe('lmstudio');
  });

  it('rejects unknown providers', () => {
    expect(() => validate({ ...base, LLM_PROVIDER: 'openai' })).toThrow(
      /LLM_PROVIDER/,
    );
  });
});

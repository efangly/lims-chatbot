import { z } from 'zod';

/**
 * Config validation strategy: zod (not Joi).
 *
 * Why zod: the rest of this service already depends on zod-friendly patterns
 * (typed, inferred shapes rather than a separate schema DSL), it gives us a
 * single source of truth for both the *runtime* validation and the static
 * `Env` TypeScript type via `z.infer`, and it mirrors the "fail fast, typed
 * config" philosophy used by the Go backend's `internal/config/config.go`
 * (validate everything once at boot, crash immediately with a clear message
 * if something required is missing).
 *
 * `LLM_PROVIDER` selects the chat model backend: `anthropic` (default, used
 * in production) or `lmstudio` (local testing). Only the variables of the
 * selected provider are required; the check lives in `superRefine` so a
 * missing key fails at boot instead of on the first chat request.
 */
export const envSchema = z
  .object({
    JWT_ACCESS_SECRET: z
      .string()
      .min(
        1,
        'JWT_ACCESS_SECRET is required (shared HS256 secret with the Go backend)',
      ),
    MCP_SERVER_URL: z
      .string()
      .url(
        'MCP_SERVER_URL must be a valid URL, e.g. http://mcp-server.internal:8090',
      ),
    MCP_SERVICE_API_KEY: z.string().min(1, 'MCP_SERVICE_API_KEY is required'),
    LLM_PROVIDER: z.enum(['anthropic', 'lmstudio']).default('anthropic'),
    ANTHROPIC_API_KEY: z.string().optional(),
    LMSTUDIO_BASE_URL: z.string().optional(),
    LMSTUDIO_API_KEY: z.string().min(1).default('lm-studio'),
    CHATBOT_MODEL: z.string().min(1, 'CHATBOT_MODEL is required'),
    CORS_ORIGIN: z.string().optional(),
    PORT: z
      .string()
      .default('3000')
      .transform((val) => parseInt(val, 10))
      .pipe(z.number().int().positive()),
  })
  .superRefine((env, ctx) => {
    if (env.LLM_PROVIDER === 'anthropic' && !env.ANTHROPIC_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['ANTHROPIC_API_KEY'],
        message: 'ANTHROPIC_API_KEY is required when LLM_PROVIDER=anthropic',
      });
    }
    if (env.LLM_PROVIDER === 'lmstudio') {
      if (!z.string().url().safeParse(env.LMSTUDIO_BASE_URL).success) {
        ctx.addIssue({
          code: 'custom',
          path: ['LMSTUDIO_BASE_URL'],
          message:
            'LMSTUDIO_BASE_URL must be a valid URL when LLM_PROVIDER=lmstudio, e.g. http://localhost:1234/v1',
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export function validate(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return result.data;
}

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
 * `ANTHROPIC_API_KEY` and `CHATBOT_MODEL` are required here too, even though
 * nothing in Phase 3 uses them yet. Rationale: they will be load-bearing as
 * soon as Phase 4 (the LangGraph chat graph) lands in this same repo, and
 * requiring them now means every environment (local/dev/staging) that runs
 * this service is provisioned correctly ahead of time instead of silently
 * booting with a broken chat feature later. `CHATBOT_MODEL` has a sane
 * default so local dev doesn't need to think about it.
 */
export const envSchema = z.object({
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
  ANTHROPIC_API_KEY: z.string().min(1, 'ANTHROPIC_API_KEY is required'),
  CHATBOT_MODEL: z.string().min(1).default('claude-haiku-4-5-20251001'),
  PORT: z
    .string()
    .default('3000')
    .transform((val) => parseInt(val, 10))
    .pipe(z.number().int().positive()),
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

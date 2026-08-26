import { z } from 'zod'

/**
 * Environment contract for the API.
 *
 * DATABASE_URL is optional so the server can boot before Supabase credentials
 * are in place. /health reports the connection as "unconfigured" in that case
 * rather than the process failing to start.
 */
const configSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3001),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  DATABASE_URL: z.url().optional(),
  SUPABASE_URL: z.url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  SUPABASE_JWT_SECRET: z.string().min(1).optional(),

  /** Signs session tokens. The default is development-only. */
  JWT_SECRET: z.string().min(16).default('dev-only-secret-change-in-production'),

  /**
   * Which price adapter to use. Defaults to the seeded fixtures so the
   * application boots before dse-portal credentials exist.
   */
  PRICE_SOURCE: z.enum(['seed', 'dse_portal']).default('seed'),
  DSE_PORTAL_URL: z.url().optional(),
  DSE_PORTAL_KEY: z.string().min(1).optional(),
})

export type Config = z.infer<typeof configSchema>

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const result = configSchema.safeParse(env)

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ')
    throw new Error(`Invalid environment configuration — ${details}`)
  }

  return result.data
}

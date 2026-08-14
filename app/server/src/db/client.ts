import { Kysely, PostgresDialect, sql } from 'kysely'
import pg from 'pg'
import type { Database } from './types.js'

export type Db = Kysely<Database>

/**
 * Builds the Kysely instance over a node-postgres pool.
 *
 * The server connects with the service role, which bypasses the row level
 * security enabled by migration V016. RLS exists to block anonymous PostgREST
 * access, not this connection.
 */
export function createDb(connectionString: string): Db {
  const pool = new pg.Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    // Supabase terminates TLS with a publicly trusted certificate.
    ssl: connectionString.includes('supabase.') ? { rejectUnauthorized: true } : undefined,
  })

  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) })
}

/** Returns true if the database answers a trivial query. */
export async function pingDb(db: Db): Promise<boolean> {
  try {
    await sql`SELECT 1`.execute(db)
    return true
  } catch {
    return false
  }
}

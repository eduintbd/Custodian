import { Kysely, PostgresDialect, sql } from 'kysely'
import pg from 'pg'
// kysely-codegen emits the root interface as DB; the rest of the codebase
// refers to it as Database.
import type { DB as Database } from './types.js'

export type Db = Kysely<Database>

/**
 * Builds the Kysely instance over a node-postgres pool.
 *
 * The server connects with the service role, which bypasses the row level
 * security enabled by migration V016. RLS exists to block anonymous PostgREST
 * access, not this connection.
 */
export function createDb(connectionString: string): Db {
  const isSupabase = connectionString.includes('supabase.')
  // Supavisor (the connection pooler) presents a self-signed certificate in
  // its chain, so strict verification fails there while it succeeds against a
  // direct project host. Direct connections keep full verification.
  //
  // TODO before production: pin Supabase's CA via `ssl: { ca }` instead of
  // relaxing verification. Acceptable for the demo; not acceptable long term.
  const isPooler = connectionString.includes('pooler.supabase.com')

  const pool = new pg.Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: isSupabase ? { rejectUnauthorized: !isPooler } : undefined,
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

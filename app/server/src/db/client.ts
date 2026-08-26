import { Kysely, PostgresDialect, sql } from 'kysely'
import pg from 'pg'

/**
 * Parse int8 (BIGINT) as a JavaScript number.
 *
 * node-postgres returns int8 as a string by default, because int8 can exceed
 * Number.MAX_SAFE_INTEGER. Every id in this schema is a BIGSERIAL, so without
 * this every id arrives as a string and request validation rejects it.
 *
 * Safe here: these are surrogate keys, nowhere near 2^53. NUMERIC (money and
 * quantities) is deliberately left as a string — that one would lose precision.
 */
pg.types.setTypeParser(20, (value) => Number(value))

/**
 * Parse date (oid 1082) as a plain string.
 *
 * By default node-postgres builds a JS Date at local midnight. Serialising that
 * to JSON converts to UTC, so in Dhaka (+6) a nav_date of 2026-08-26 reached
 * the client as "2026-08-25T18:00:00.000Z" and displayed as the previous day.
 * A calendar date has no timezone; keeping it as the string Postgres sent is
 * both simpler and correct.
 */
pg.types.setTypeParser(1082, (value) => value)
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

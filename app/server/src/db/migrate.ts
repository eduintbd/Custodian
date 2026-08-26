import { readdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import pg from 'pg'

const MIGRATIONS_DIR = resolve(process.cwd(), '../../supabase/migrations')

/**
 * Applies every .sql file in supabase/migrations in filename order.
 *
 * Each file runs inside its own transaction and is recorded in _migrations,
 * so re-running the command is a no-op rather than an error.
 */
export async function migrate(connectionString: string): Promise<string[]> {
  const client = new pg.Client({ connectionString })
  await client.connect()
  const applied: string[] = []

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS _migrations (
        filename   TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `)

    const done = new Set(
      (await client.query<{ filename: string }>('SELECT filename FROM _migrations'))
        .rows.map((r) => r.filename),
    )

    const files = (await readdir(MIGRATIONS_DIR))
      .filter((f) => f.endsWith('.sql'))
      .sort()

    for (const file of files) {
      if (done.has(file)) continue

      const sql = await readFile(join(MIGRATIONS_DIR, file), 'utf8')
      await client.query('BEGIN')
      try {
        await client.query(sql)
        await client.query('INSERT INTO _migrations (filename) VALUES ($1)', [file])
        await client.query('COMMIT')
        applied.push(file)
        console.log(`applied ${file}`)
      } catch (error) {
        await client.query('ROLLBACK')
        throw new Error(`migration ${file} failed: ${(error as Error).message}`)
      }
    }
  } finally {
    await client.end()
  }

  return applied
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}`) {
  process.loadEnvFile('.env')
  const url = process.env.DATABASE_URL
  if (!url) {
    console.error('DATABASE_URL is not set')
    process.exit(1)
  }
  const applied = await migrate(url)
  console.log(applied.length === 0 ? 'already up to date' : `applied ${applied.length} migration(s)`)
}

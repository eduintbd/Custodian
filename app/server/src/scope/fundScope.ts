import { sql } from 'kysely'
import type { Db } from '../db/client.js'

export interface UserScope {
  scopeType: 'amc' | 'trustee' | 'custodian'
  scopeEntityId: number | null
}

/**
 * Resolves a user's scope to the fund ids they may see.
 *
 * Funds are organised asset-manager-wise, so an AMC user is confined to their
 * own manager's funds and a trustee to the funds it is trustee of. The
 * custodian sees everything; that asymmetry is the mandate, not an oversight.
 */
export async function visibleFundIds(db: Db, scope: UserScope): Promise<number[]> {
  if (scope.scopeType === 'custodian') {
    const r = await sql<{ id: number }>`SELECT id FROM fund_funds ORDER BY id`.execute(db)
    return r.rows.map((x) => Number(x.id))
  }

  if (scope.scopeEntityId === null) return []

  const rows =
    scope.scopeType === 'amc'
      ? await sql<{ id: number }>`
          SELECT id FROM fund_funds WHERE amc_id = ${scope.scopeEntityId} ORDER BY id
        `.execute(db)
      : await sql<{ id: number }>`
          SELECT id FROM fund_funds WHERE trustee_id = ${scope.scopeEntityId} ORDER BY id
        `.execute(db)

  return rows.rows.map((x) => Number(x.id))
}

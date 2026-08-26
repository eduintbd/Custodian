import type { FastifyPluginAsync } from 'fastify'
import { sql } from 'kysely'
import { z } from 'zod'
import type { Db } from '../db/client.js'
import { createHolder, subscribe } from '../units/unitService.js'
import { visibleFundIds } from '../scope/fundScope.js'

const holderBody = z.object({
  fundId: z.number().int().positive(),
  holderName: z.string().min(1),
  holderType: z.enum(['individual', 'institutional']),
  registryType: z.enum(['demat_bo', 'e_certificate']),
  taxId: z.string().min(1),
  kycStatus: z.enum(['pending', 'verified', 'expired', 'rejected']),
})

const subscribeBody = z.object({
  holderId: z.number().int().positive(),
  units: z.number().positive(),
  pricePerUnit: z.number().positive(),
})

export const unitRoutes: FastifyPluginAsync<{ db: Db }> = async (app, { db }) => {
  app.post('/api/units/holders', async (request, reply) => {
    const user = app.requireRole(request, 'custodian_ops', 'custodian_manager')

    const parsed = holderBody.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'invalid payload' })
    }

    const allowed = await visibleFundIds(db, user)
    if (!allowed.includes(parsed.data.fundId)) {
      return reply.code(403).send({ error: 'fund is outside your scope' })
    }

    try {
      return await createHolder(db, parsed.data)
    } catch (error) {
      return reply.code(422).send({ error: (error as Error).message })
    }
  })

  app.post('/api/units/subscribe', async (request, reply) => {
    const user = app.requireRole(request, 'custodian_ops', 'custodian_manager')

    const parsed = subscribeBody.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'invalid payload' })
    }

    try {
      return await subscribe(db, { ...parsed.data, executedBy: user.sub })
    } catch (error) {
      // 422 covers the KYC refusal, which is a demo highlight rather than a bug.
      return reply.code(422).send({ error: (error as Error).message })
    }
  })

  app.get('/api/units/holders', async (request) => {
    const user = app.requireAuth(request)
    const allowed = await visibleFundIds(db, user)
    if (allowed.length === 0) return { holders: [] }

    const rows = await sql<Record<string, unknown>>`
      SELECT h.id, h.holder_name, h.holder_type, h.registry_type, h.tax_id,
             h.units_held, h.status,
             f.fund_name, f.fund_code, a.name AS amc_name,
             k.kyc_status, acc.cdbl_bo_id,
             (SELECT COUNT(*) FROM fund_unit_certificates c WHERE c.unit_holder_id = h.id)
               AS certificate_count
      FROM fund_unit_holders h
      JOIN fund_funds f ON f.id = h.fund_id
      JOIN fund_amcs a  ON a.id = f.amc_id
      LEFT JOIN aml_kyc_profiles k       ON k.unit_holder_id = h.id
      LEFT JOIN cst_custody_accounts acc ON acc.id = h.bo_account_id
      WHERE h.fund_id = ANY(${allowed})
      ORDER BY h.registry_type, h.holder_name
    `.execute(db)

    return { holders: rows.rows }
  })

  app.get('/api/units/certificates', async (request) => {
    const user = app.requireAuth(request)
    const allowed = await visibleFundIds(db, user)
    if (allowed.length === 0) return { certificates: [] }

    const rows = await sql<Record<string, unknown>>`
      SELECT c.certificate_number, c.folio_number, c.distinctive_from,
             c.distinctive_to, c.units, c.status, c.issued_at,
             h.holder_name, f.fund_code, f.fund_name
      FROM fund_unit_certificates c
      JOIN fund_unit_holders h ON h.id = c.unit_holder_id
      JOIN fund_funds f        ON f.id = h.fund_id
      WHERE h.fund_id = ANY(${allowed})
      ORDER BY c.certificate_number
    `.execute(db)

    return { certificates: rows.rows }
  })
}

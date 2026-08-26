import type { FastifyPluginAsync } from 'fastify'
import { sql } from 'kysely'
import { z } from 'zod'
import type { Db } from '../db/client.js'
import { firstRow } from '../db/rows.js'
import { buildTrusteeReport } from '../reports/trusteeReport.js'
import { buildBsecReport, type ValidationError } from '../reports/bsecReport.js'
import { visibleFundIds } from '../scope/fundScope.js'

const generateBody = z.object({
  navCalculationId: z.number().int().positive(),
  destination: z.enum(['trustee', 'bsec']),
})

const submitBody = z.object({
  submittedTo: z.enum(['trustee', 'bsec']),
})

export const reportRoutes: FastifyPluginAsync<{ db: Db }> = async (app, { db }) => {
  app.post('/api/reports/generate', async (request, reply) => {
    const user = app.requireRole(request, 'compliance_officer', 'custodian_manager')

    const parsed = generateBody.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'invalid payload' })
    }

    const { navCalculationId, destination } = parsed.data

    try {
      // Built as two named values rather than a ternary: `'x' in payload`
      // narrowing across a union of these two shapes yields unknown.
      const bsec = destination === 'bsec'
        ? await buildBsecReport(db, navCalculationId)
        : null
      const payload = bsec ?? await buildTrusteeReport(db, navCalculationId)

      const allowed = await visibleFundIds(db, user)
      if (!allowed.includes(payload.fundId)) {
        return reply.code(403).send({ error: 'fund is outside your scope' })
      }

      const isTrustee = destination === 'trustee'
      const templateCode = isTrustee ? 'TRUSTEE_NAV' : 'BSEC_RULE15'

      const template = await sql<{ id: number }>`
        INSERT INTO reg_report_templates
          (template_code, template_name, report_type, regulator, output_format)
        VALUES (${templateCode},
                ${isTrustee ? 'Trustee NAV report' : 'BSEC Rule 15 monthly'},
                ${isTrustee ? 'trustee_nav' : 'rule_15_monthly'},
                ${isTrustee ? 'trustee' : 'bsec'}, 'pdf')
        ON CONFLICT (template_code) DO UPDATE SET template_name = EXCLUDED.template_name
        RETURNING id
      `.execute(db)

      const errors: ValidationError[] = bsec?.validationErrors ?? []
      const periodFrom = bsec?.periodFrom ?? payload.navDate

      const run = await sql<{ id: number }>`
        INSERT INTO reg_report_runs
          (template_id, fund_id, report_period_from, report_period_to, generated_by, status)
        VALUES (${firstRow(template, 'the report template').id}, ${payload.fundId},
                ${periodFrom}, ${payload.navDate}, ${user.sub},
                ${errors.length > 0 ? 'draft' : 'validated'})
        RETURNING id
      `.execute(db)

      const runId = Number(firstRow(run, 'the report run').id)

      // Locks the report to the exact NAV it reports on.
      if (isTrustee) {
        await sql`
          INSERT INTO reg_trustee_reports
            (report_run_id, trustee_id, nav_calculation_id, payload)
          VALUES (${runId}, ${payload.trusteeId}, ${navCalculationId},
                  ${JSON.stringify(payload)}::jsonb)
        `.execute(db)
      }

      for (const err of errors) {
        await sql`
          INSERT INTO reg_report_validation_errors
            (report_run_id, error_type, severity, error_message)
          VALUES (${runId}, ${err.errorType}, ${err.severity}, ${err.message})
        `.execute(db)
      }

      return { reportRunId: runId, payload }
    } catch (error) {
      return reply.code(409).send({ error: (error as Error).message })
    }
  })

  app.post('/api/reports/:id/submit', async (request, reply) => {
    const user = app.requireRole(request, 'compliance_officer')
    const runId = Number((request.params as { id: string }).id)

    const parsed = submitBody.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: 'submittedTo must be trustee or bsec' })
    }

    const existing = await sql<{ status: string }>`
      SELECT status FROM reg_report_runs WHERE id = ${runId}`.execute(db)

    const status = existing.rows[0]?.status
    if (status === undefined) return reply.code(404).send({ error: 'report run not found' })
    if (status === 'draft') {
      return reply.code(409).send({
        error: 'report has unresolved validation errors and cannot be submitted',
      })
    }

    await sql`
      INSERT INTO reg_submissions
        (report_run_id, submitted_to, submission_method, submission_reference,
         submitted_by, submitted_at)
      VALUES (${runId}, ${parsed.data.submittedTo}, 'portal',
              ${`SUB-${runId}-${parsed.data.submittedTo.toUpperCase()}`}, ${user.sub}, NOW())
    `.execute(db)

    await sql`UPDATE reg_report_runs SET status = 'submitted' WHERE id = ${runId}`.execute(db)

    return { ok: true, submissionReference: `SUB-${runId}-${parsed.data.submittedTo.toUpperCase()}` }
  })

  /**
   * Statutory filing calendar.
   *
   * Merged in from the former standalone Regulatory Reporting screen: the
   * deadlines and the filings that satisfy them belong on one page, not two.
   */
  app.get('/api/reports/calendar', async (request) => {
    app.requireAuth(request)

    const rows = await sql<Record<string, unknown>>`
      SELECT c.id, c.filing_period_label, c.period_from, c.period_to, c.due_date, c.status,
             t.template_name, t.regulator, t.output_format,
             (c.due_date - CURRENT_DATE) AS days_remaining
      FROM reg_filing_calendar c
      JOIN reg_report_templates t ON t.id = c.template_id
      ORDER BY c.due_date
    `.execute(db)

    return { calendar: rows.rows }
  })

  app.get('/api/reports', async (request) => {
    const user = app.requireAuth(request)
    const allowed = await visibleFundIds(db, user)
    if (allowed.length === 0) return { reports: [] }

    const rows = await sql<Record<string, unknown>>`
      SELECT r.id, r.report_period_from, r.report_period_to, r.status, r.generated_at,
             t.template_name, t.regulator, f.fund_name, f.fund_code,
             s.submission_reference, s.submitted_at,
             (SELECT COUNT(*) FROM reg_report_validation_errors e WHERE e.report_run_id = r.id)
               AS error_count
      FROM reg_report_runs r
      JOIN reg_report_templates t ON t.id = r.template_id
      LEFT JOIN fund_funds f      ON f.id = r.fund_id
      LEFT JOIN reg_submissions s ON s.report_run_id = r.id
      WHERE r.fund_id = ANY(${allowed})
      ORDER BY r.generated_at DESC
      LIMIT 50
    `.execute(db)

    return { reports: rows.rows }
  })
}

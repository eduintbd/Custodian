import type { ModuleConfig } from "../types";

/**
 * Demo dataset for the front-end. Each module config maps 1:1 to a backend
 * resource (e.g. `custody` -> GET /api/custody/holdings). When the API + Supabase
 * are live, these are replaced by fetched data of the same shape.
 */

export const MODULES: ModuleConfig[] = [
  // ---------------------------------------------------------------- CUSTODY
  {
    key: "custody",
    path: "/custody",
    title: "Custody & Safekeeping",
    group: "Custody operations",
    icon: "vault",
    eyebrow: "Module 01",
    subtitle:
      "Per-client segregated and beneficial-owner accounts mapped to CDBL, with an immutable position ledger.",
    rules: ["Rule 12 · Segregation", "Rule 14 · Records"],
    stats: [
      { key: "Custody accounts", value: "1,284", hint: "across 312 mutual funds", tone: "accent" },
      { key: "Assets under custody", value: "৳48,920 Cr", hint: "market value", trend: { dir: "up", label: "+2.4% MoM" } },
      { key: "Segregated BO accounts", value: "312", hint: "1 per fund", tone: "gold", rule: "Rule 12" },
      { key: "Movements today", value: "486", hint: "receipts + deliveries" },
    ],
    tables: [
      {
        id: "holdings",
        label: "Holdings",
        columns: [
          { key: "client", label: "Client", kind: "primary" },
          { key: "asset", label: "Asset" },
          { key: "isin", label: "ISIN", kind: "mono" },
          { key: "total", label: "Total", kind: "num" },
          { key: "free", label: "Free", kind: "num" },
          { key: "pledged", label: "Pledged", kind: "num" },
          { key: "status", label: "Status", kind: "pill", tone: { Active: "good", Frozen: "warn" } },
        ],
        rows: [
          { client: "UCB Balanced Growth Fund", asset: "GRAMEENPHONE", isin: "BD0272GP0006", total: 1250000, free: 1100000, pledged: 150000, status: "Active" },
          { client: "Ekush First Unit Fund", asset: "SQUARE PHARMA", isin: "BD0181SQ0005", total: 890000, free: 890000, pledged: 0, status: "Active" },
          { client: "Edge Bangladesh Equity Fund", asset: "BEXIMCO", isin: "BD0130BE0000", total: 2100000, free: 1950000, pledged: 150000, status: "Active" },
          { client: "Prime Finance First Mutual Fund", asset: "BRAC BANK", isin: "BD0284BB0002", total: 640000, free: 640000, pledged: 0, status: "Active" },
          { client: "UCB Balanced Growth Fund", asset: "RENATA", isin: "BD0198RN0004", total: 75000, free: 55000, pledged: 20000, status: "Frozen" },
        ],
      },
      {
        id: "movements",
        label: "Position ledger",
        note: "Immutable — write-only (Rule 14). Positions are derived from these movements.",
        columns: [
          { key: "date", label: "Date", kind: "mono" },
          { key: "account", label: "Account", kind: "mono" },
          { key: "asset", label: "Asset", kind: "primary" },
          { key: "type", label: "Movement", kind: "pill", tone: { Receipt: "good", Delivery: "info", "Transfer in": "good", "Transfer out": "warn", Pledge: "warn" } },
          { key: "qty", label: "Quantity", kind: "num" },
          { key: "ref", label: "Reference", kind: "mono" },
        ],
        rows: [
          { date: "14 Aug 2026", account: "CST-000241", asset: "GRAMEENPHONE", type: "Receipt", qty: 50000, ref: "SETL-88213" },
          { date: "14 Aug 2026", account: "CST-000118", asset: "SQUARE PHARMA", type: "Delivery", qty: 12000, ref: "SETL-88220" },
          { date: "14 Aug 2026", account: "CST-000241", asset: "BEXIMCO", type: "Pledge", qty: 150000, ref: "PLG-00412" },
          { date: "13 Aug 2026", account: "CST-000305", asset: "BRAC BANK", type: "Transfer in", qty: 40000, ref: "TRF-01188" },
          { date: "13 Aug 2026", account: "CST-000077", asset: "RENATA", type: "Delivery", qty: 8000, ref: "SETL-88109" },
        ],
      },
      {
        id: "pledges",
        label: "Pledges & liens",
        columns: [
          { key: "account", label: "Account", kind: "mono" },
          { key: "asset", label: "Asset", kind: "primary" },
          { key: "type", label: "Type", kind: "pill", tone: { Pledge: "info", Lien: "warn", "Lock-in": "neutral" } },
          { key: "qty", label: "Quantity", kind: "num" },
          { key: "pledgee", label: "Pledgee" },
          { key: "status", label: "Status", kind: "pill", tone: { Active: "warn", Released: "good" } },
        ],
        rows: [
          { account: "CST-000241", asset: "BEXIMCO", type: "Pledge", qty: 150000, pledgee: "City Bank PLC", status: "Active" },
          { account: "CST-000077", asset: "RENATA", type: "Lien", qty: 20000, pledgee: "IDLC Finance", status: "Active" },
          { account: "CST-000112", asset: "GRAMEENPHONE", type: "Lock-in", qty: 500000, pledgee: "—", status: "Active" },
          { account: "CST-000118", asset: "SQUARE PHARMA", type: "Pledge", qty: 60000, pledgee: "BRAC Bank PLC", status: "Released" },
        ],
      },
    ],
  },

  // -------------------------------------------------------------- SETTLEMENT
  {
    key: "settlement",
    path: "/settlement",
    title: "Settlement & Clearing",
    group: "Custody operations",
    icon: "swap",
    eyebrow: "Module 02",
    subtitle: "Instruction-to-settlement pipeline with DVP/RVP against the DSE/CSE cycle — ready for T+1.",
    rules: ["T+2 → T+1 ready"],
    stats: [
      { key: "Instructions today", value: "342", hint: "DVP 214 · RVP 128" },
      { key: "Pending settlement", value: "৳1,842 Cr", hint: "T+2 window", tone: "info" },
      { key: "Matched rate", value: "97.4%", trend: { dir: "up", label: "+1.2pp" } },
      { key: "Failed trades", value: "6", hint: "in follow-up", tone: "gold" },
    ],
    tables: [
      {
        id: "instructions",
        label: "Settlement instructions",
        columns: [
          { key: "ref", label: "Ref", kind: "mono" },
          { key: "client", label: "Client", kind: "primary" },
          { key: "asset", label: "Asset" },
          { key: "side", label: "Side", kind: "pill", tone: { Buy: "good", Sell: "info" } },
          { key: "qty", label: "Qty", kind: "num" },
          { key: "price", label: "Price", kind: "num" },
          { key: "sd", label: "Settle date", kind: "mono" },
          { key: "status", label: "Status", kind: "pill", tone: { Settled: "good", Matched: "info", Validated: "neutral", Draft: "neutral", Failed: "bad" } },
        ],
        rows: [
          { ref: "SETL-88213", client: "Sandhani Life", asset: "GRAMEENPHONE", side: "Buy", qty: 50000, price: 312.4, sd: "16 Aug", status: "Matched" },
          { ref: "SETL-88220", client: "BRAC Bank PF", asset: "SQUARE PHARMA", side: "Sell", qty: 12000, price: 214.8, sd: "16 Aug", status: "Settled" },
          { ref: "SETL-88231", client: "LR Global BD", asset: "BEXIMCO", side: "Buy", qty: 80000, price: 118.2, sd: "17 Aug", status: "Validated" },
          { ref: "SETL-88240", client: "Aberdeen Asia", asset: "BRAC BANK", side: "Buy", qty: 40000, price: 54.6, sd: "17 Aug", status: "Draft" },
          { ref: "SETL-88109", client: "ICB AMCL", asset: "RENATA", side: "Sell", qty: 8000, price: 1240.0, sd: "15 Aug", status: "Failed" },
        ],
      },
      {
        id: "failed",
        label: "Failed trades",
        columns: [
          { key: "ref", label: "Instruction", kind: "mono" },
          { key: "reason", label: "Reason" },
          { key: "aged", label: "Aged (days)", kind: "num" },
          { key: "status", label: "Follow-up", kind: "pill", tone: { Open: "warn", Escalated: "bad", Resolved: "good" } },
        ],
        rows: [
          { ref: "SETL-88109", reason: "Insufficient free balance at CDBL", aged: 1, status: "Escalated" },
          { ref: "SETL-87990", reason: "Counterparty broker short delivery", aged: 3, status: "Open" },
          { ref: "SETL-87941", reason: "Price mismatch vs contract note", aged: 2, status: "Open" },
        ],
      },
      {
        id: "batches",
        label: "Settlement batches",
        columns: [
          { key: "date", label: "Date", kind: "mono" },
          { key: "exch", label: "Exchange", kind: "pill", tone: { DSE: "info", CSE: "neutral" } },
          { key: "cycle", label: "Cycle", kind: "mono" },
          { key: "items", label: "Items", kind: "num" },
          { key: "cash", label: "Cash value", kind: "num" },
          { key: "status", label: "Status", kind: "pill", tone: { Settled: "good", Processing: "info", Open: "neutral", Closed: "neutral" } },
        ],
        rows: [
          { date: "15 Aug 2026", exch: "DSE", cycle: "T2", items: 214, cash: 84200000, status: "Processing" },
          { date: "15 Aug 2026", exch: "CSE", cycle: "T2", items: 38, cash: 12400000, status: "Open" },
          { date: "14 Aug 2026", exch: "DSE", cycle: "T2", items: 268, cash: 96800000, status: "Settled" },
        ],
      },
    ],
  },

  // -------------------------------------------------------- CORPORATE ACTIONS
  {
    key: "corporate-actions",
    path: "/corporate-actions",
    title: "Corporate Actions & Income",
    group: "Custody operations",
    icon: "gift",
    eyebrow: "Module 03",
    subtitle: "Entitlements calculated on record date, collected and passed through to clients accurately and on time.",
    rules: ["Rule 4 · Income pass-through"],
    stats: [
      { key: "Active events", value: "23", hint: "12 cash · 11 stock" },
      { key: "Entitlements (MTD)", value: "৳214 Cr", hint: "across clients", tone: "accent" },
      { key: "Tax withheld (MTD)", value: "৳6.4 Cr", hint: "gross-up tracked" },
      { key: "Pending pass-through", value: "৳18 Cr", hint: "4 events", tone: "gold", rule: "Rule 4(2)" },
    ],
    tables: [
      {
        id: "events",
        label: "Events",
        columns: [
          { key: "asset", label: "Asset", kind: "primary" },
          { key: "type", label: "Type", kind: "pill", tone: { "Cash dividend": "good", Bonus: "info", Rights: "warn", Split: "neutral", Interest: "good" } },
          { key: "record", label: "Record date", kind: "mono" },
          { key: "payment", label: "Payment date", kind: "mono" },
          { key: "detail", label: "Terms", kind: "mono" },
          { key: "status", label: "Status", kind: "pill", tone: { Completed: "good", Processing: "info", Confirmed: "neutral", Announced: "neutral" } },
        ],
        rows: [
          { asset: "GRAMEENPHONE", type: "Cash dividend", record: "20 Aug", payment: "10 Sep", detail: "৳13.0 / sh", status: "Confirmed" },
          { asset: "SQUARE PHARMA", type: "Bonus", record: "18 Aug", payment: "05 Sep", detail: "10%", status: "Processing" },
          { asset: "BEXIMCO", type: "Rights", record: "25 Aug", payment: "—", detail: "1R:2 @ ৳10", status: "Announced" },
          { asset: "RENATA", type: "Cash dividend", record: "12 Aug", payment: "01 Sep", detail: "৳55.0 / sh", status: "Completed" },
          { asset: "BRAC BANK", type: "Interest", record: "14 Aug", payment: "28 Aug", detail: "Coupon 8.5%", status: "Processing" },
        ],
      },
      {
        id: "entitlements",
        label: "Entitlements",
        columns: [
          { key: "client", label: "Client", kind: "primary" },
          { key: "asset", label: "Asset" },
          { key: "holding", label: "Holding @ RD", kind: "num" },
          { key: "gross", label: "Gross", kind: "num" },
          { key: "tax", label: "Tax", kind: "num" },
          { key: "net", label: "Net", kind: "num" },
          { key: "status", label: "Status", kind: "pill", tone: { Credited: "good", Paid: "good", Approved: "info", Calculated: "neutral" } },
        ],
        rows: [
          { client: "Sandhani Life", asset: "GRAMEENPHONE", holding: 1250000, gross: 16250000, tax: 1625000, net: 14625000, status: "Approved" },
          { client: "BRAC Bank PF", asset: "RENATA", holding: 40000, gross: 2200000, tax: 220000, net: 1980000, status: "Credited" },
          { client: "LR Global BD", asset: "SQUARE PHARMA", holding: 890000, gross: 0, tax: 0, net: 0, status: "Calculated" },
          { client: "ICB AMCL", asset: "GRAMEENPHONE", holding: 320000, gross: 4160000, tax: 416000, net: 3744000, status: "Approved" },
        ],
      },
    ],
  },

  // -------------------------------------------------------------- FUND CUSTODY
  {
    key: "fund",
    path: "/fund",
    title: "Fund Custody & Cash Control",
    group: "Custody operations",
    icon: "shield",
    eyebrow: "Module 04",
    subtitle:
      "Built for the Mutual Fund Rules 2025 — custodian holds and controls fund cash, independent of the trustee.",
    rules: ["MF Rules 2025 · Fund cash control", "MF Rules 2025 · Custodian ≠ Trustee"],
    stats: [
      { key: "Funds under custody", value: "61", hint: "open + closed end", tone: "gold", rule: "MF 2025" },
      { key: "Fund cash controlled", value: "৳3,410 Cr", hint: "custodian-operated", tone: "gold", rule: "MF 2025" },
      { key: "NAV published today", value: "58 / 61", hint: "3 pending approval" },
      { key: "Limit breaches", value: "2", hint: "open, acknowledged", tone: "info" },
    ],
    tables: [
      {
        id: "funds",
        label: "Funds",
        columns: [
          { key: "fund", label: "Fund", kind: "primary" },
          { key: "amc", label: "AMC" },
          { key: "trustee", label: "Trustee" },
          { key: "type", label: "Type", kind: "pill", tone: { "Open-end": "info", "Closed-end": "neutral", ETF: "good" } },
          { key: "nav", label: "NAV/unit", kind: "num" },
          { key: "aum", label: "AUM", kind: "num" },
        ],
        rows: [
          { fund: "BRAC Unit Fund One", amc: "BRAC EPL Investments", trustee: "Sandhani Life", type: "Open-end", nav: 12.84, aum: 4200000000 },
          { fund: "MTB Unit Fund", amc: "Alliance Capital AM", trustee: "BGIC", type: "Open-end", nav: 9.62, aum: 1850000000 },
          { fund: "LR Global BD Growth", amc: "LR Global BD", trustee: "IDLC Trustee", type: "Closed-end", nav: 14.21, aum: 3100000000 },
          { fund: "ICB AMCL Islamic", amc: "ICB Asset Mgmt", trustee: "ICB Capital", type: "Open-end", nav: 11.05, aum: 980000000 },
          { fund: "UFL Balanced ETF", amc: "UFL Asset Mgmt", trustee: "Green Delta", type: "ETF", nav: 108.4, aum: 2400000000 },
        ],
      },
      {
        id: "cash",
        label: "Fund cash (MF 2025)",
        note: "Custodian-controlled pooled-fund accounts. AMCs are restricted to executing secondary-market trades only.",
        columns: [
          { key: "fund", label: "Fund", kind: "primary" },
          { key: "bank", label: "Bank" },
          { key: "acct", label: "A/C type", kind: "pill", tone: { Settlement: "info", Income: "good", Subscription: "neutral" } },
          { key: "type", label: "Flow", kind: "pill", tone: { "Subscription in": "good", "Redemption out": "warn", "Trade settlement": "info", "Dividend recd": "good" } },
          { key: "amount", label: "Amount", kind: "num" },
          { key: "status", label: "Status", kind: "pill", tone: { Executed: "good", Approved: "info", Pending: "warn" } },
        ],
        rows: [
          { fund: "BRAC Unit Fund One", bank: "BRAC Bank PLC", acct: "Settlement", type: "Trade settlement", amount: 84200000, status: "Executed" },
          { fund: "MTB Unit Fund", bank: "Mutual Trust Bank", acct: "Subscription", type: "Subscription in", amount: 42000000, status: "Approved" },
          { fund: "LR Global BD Growth", bank: "City Bank PLC", acct: "Income", type: "Dividend recd", amount: 18400000, status: "Executed" },
          { fund: "ICB AMCL Islamic", bank: "Islami Bank BD", acct: "Settlement", type: "Redemption out", amount: 9600000, status: "Pending" },
        ],
      },
      {
        id: "nav",
        label: "NAV computations",
        columns: [
          { key: "fund", label: "Fund", kind: "primary" },
          { key: "date", label: "NAV date", kind: "mono" },
          { key: "assets", label: "Total assets", kind: "num" },
          { key: "liab", label: "Liabilities", kind: "num" },
          { key: "units", label: "Units", kind: "num" },
          { key: "nav", label: "NAV/unit", kind: "num" },
          { key: "status", label: "Status", kind: "pill", tone: { Published: "good", Approved: "info", Draft: "neutral" } },
        ],
        rows: [
          { fund: "BRAC Unit Fund One", date: "14 Aug", assets: 4260000000, liab: 60000000, units: 327000000, nav: 12.84, status: "Published" },
          { fund: "MTB Unit Fund", date: "14 Aug", assets: 1892000000, liab: 42000000, units: 192000000, nav: 9.62, status: "Approved" },
          { fund: "UFL Balanced ETF", date: "14 Aug", assets: 2440000000, liab: 40000000, units: 22140000, nav: 108.4, status: "Draft" },
        ],
      },
    ],
  },

  // ----------------------------------------------------------- RECONCILIATION
  {
    key: "reconciliation",
    path: "/reconciliation",
    title: "Reconciliation Engine",
    group: "Control & compliance",
    icon: "check",
    eyebrow: "Module 07",
    subtitle: "Automated three-way matching across CDBL, brokers and banks — breaks surfaced, aged and routed.",
    stats: [
      { key: "Auto-match rate", value: "96.1%", trend: { dir: "up", label: "+0.8pp" }, tone: "accent" },
      { key: "Open breaks", value: "14", hint: "3 escalated", tone: "gold" },
      { key: "Statements imported", value: "9", hint: "today · CDBL/broker/bank" },
      { key: "Items reconciled", value: "12,480", hint: "today" },
    ],
    tables: [
      {
        id: "runs",
        label: "Reconciliation runs",
        columns: [
          { key: "type", label: "Type", kind: "pill", tone: { Securities: "info", Cash: "good", Trade: "neutral" } },
          { key: "date", label: "Date", kind: "mono" },
          { key: "matched", label: "Matched", kind: "num" },
          { key: "breaks", label: "Breaks", kind: "num" },
          { key: "status", label: "Status", kind: "pill", tone: { Completed: "good", "Completed w/ breaks": "warn", Running: "info" } },
        ],
        rows: [
          { type: "Securities", date: "14 Aug", matched: 4820, breaks: 6, status: "Completed w/ breaks" },
          { type: "Cash", date: "14 Aug", matched: 3110, breaks: 4, status: "Completed w/ breaks" },
          { type: "Trade", date: "14 Aug", matched: 4550, breaks: 4, status: "Completed w/ breaks" },
          { type: "Securities", date: "13 Aug", matched: 4790, breaks: 0, status: "Completed" },
        ],
      },
      {
        id: "breaks",
        label: "Breaks",
        columns: [
          { key: "type", label: "Break type", kind: "pill", tone: { "Qty mismatch": "warn", "Missing internal": "bad", "Missing external": "warn", "Amount mismatch": "warn" } },
          { key: "entity", label: "Internal entity", kind: "mono" },
          { key: "diff", label: "Difference", kind: "num" },
          { key: "cause", label: "Root cause" },
          { key: "status", label: "Status", kind: "pill", tone: { Open: "warn", Investigating: "info", Escalated: "bad", Resolved: "good" } },
        ],
        rows: [
          { type: "Qty mismatch", entity: "HLD-000241", diff: 500, cause: "Pending pledge release", status: "Investigating" },
          { type: "Missing external", entity: "SETL-87990", diff: 12000, cause: "Broker short delivery", status: "Escalated" },
          { type: "Amount mismatch", entity: "CASH-4471", diff: 4200, cause: "Bank charge not booked", status: "Open" },
          { type: "Missing internal", entity: "—", diff: 8000, cause: "Unrecorded corporate action", status: "Open" },
        ],
      },
    ],
  },

  // -------------------------------------------------------- REGULATORY REPORTING
  {
    key: "regulatory",
    path: "/regulatory",
    title: "Regulatory Reporting",
    group: "Control & compliance",
    icon: "doc",
    eyebrow: "Module 08",
    subtitle: "The monthly BSEC filing compiled from live data and ready before the 10th — plus Bangladesh Bank returns.",
    rules: ["Rule 15 · Monthly filing"],
    stats: [
      { key: "Next filing due", value: "10 Sep", hint: "Rule 15 monthly", tone: "gold", rule: "Rule 15" },
      { key: "Reports this month", value: "34", hint: "28 submitted" },
      { key: "Validation errors", value: "0", hint: "current run", tone: "accent" },
      { key: "On-time rate (12m)", value: "100%", trend: { dir: "up", label: "no misses" } },
    ],
    tables: [
      {
        id: "calendar",
        label: "Filing calendar",
        columns: [
          { key: "report", label: "Report", kind: "primary" },
          { key: "regulator", label: "Regulator", kind: "pill", tone: { BSEC: "info", "Bangladesh Bank": "neutral" } },
          { key: "period", label: "Period", kind: "mono" },
          { key: "due", label: "Due", kind: "mono" },
          { key: "status", label: "Status", kind: "pill", tone: { Submitted: "good", "In progress": "info", Upcoming: "neutral", Overdue: "bad" } },
        ],
        rows: [
          { report: "Rule 15 Monthly Custody Return", regulator: "BSEC", period: "Aug 2026", due: "10 Sep", status: "In progress" },
          { report: "FX & Repatriation Statement", regulator: "Bangladesh Bank", period: "Aug 2026", due: "15 Sep", status: "Upcoming" },
          { report: "Rule 15 Monthly Custody Return", regulator: "BSEC", period: "Jul 2026", due: "10 Aug", status: "Submitted" },
          { report: "Quarterly Holdings Statement", regulator: "BSEC", period: "Q2 2026", due: "31 Jul", status: "Submitted" },
        ],
      },
      {
        id: "runs",
        label: "Report runs",
        columns: [
          { key: "report", label: "Report", kind: "primary" },
          { key: "client", label: "Scope" },
          { key: "generated", label: "Generated", kind: "mono" },
          { key: "format", label: "Format", kind: "mono" },
          { key: "status", label: "Status", kind: "pill", tone: { Submitted: "good", Validated: "info", Draft: "neutral", Rejected: "bad" } },
        ],
        rows: [
          { report: "Rule 15 Monthly", client: "All clients", generated: "14 Aug", format: "XLSX", status: "Validated" },
          { report: "Holdings Statement", client: "Aberdeen Asia (FPI)", generated: "13 Aug", format: "PDF", status: "Submitted" },
          { report: "FX Repatriation", client: "FPI clients", generated: "12 Aug", format: "CSV", status: "Draft" },
        ],
      },
    ],
  },

  // ------------------------------------------------------------------ AML/KYC
  {
    key: "aml",
    path: "/aml",
    title: "AML / KYC & Compliance",
    group: "Control & compliance",
    icon: "alert",
    eyebrow: "Module 09",
    subtitle: "e-KYC onboarding, sanctions/PEP screening and transaction monitoring with STR filing to BFIU.",
    rules: ["Rule 16 · Inspection", "Rule 14(3) · 7-yr retention"],
    stats: [
      { key: "KYC verified", value: "298 / 312", hint: "14 in review", tone: "accent" },
      { key: "Open alerts", value: "9", hint: "2 high severity", tone: "gold" },
      { key: "Screening hits", value: "3", hint: "pending disposition", tone: "info" },
      { key: "STRs filed (YTD)", value: "5", hint: "to BFIU" },
    ],
    tables: [
      {
        id: "kyc",
        label: "KYC profiles",
        columns: [
          { key: "client", label: "Client", kind: "primary" },
          { key: "status", label: "KYC", kind: "pill", tone: { Verified: "good", Pending: "warn", Expired: "bad", Rejected: "bad" } },
          { key: "risk", label: "Risk", kind: "pill", tone: { Low: "good", Medium: "warn", High: "bad" } },
          { key: "method", label: "Method", kind: "mono" },
          { key: "review", label: "Next review", kind: "mono" },
        ],
        rows: [
          { client: "Sandhani Life Insurance", status: "Verified", risk: "Low", method: "e-KYC", review: "12 Feb 2027" },
          { client: "Aberdeen Asia (FPI)", status: "Verified", risk: "Medium", method: "Manual", review: "30 Nov 2026" },
          { client: "Crown Cement Ltd", status: "Pending", risk: "Medium", method: "e-KYC", review: "—" },
          { client: "Offshore Holdings SA", status: "Verified", risk: "High", method: "Manual", review: "01 Oct 2026" },
        ],
      },
      {
        id: "alerts",
        label: "Transaction alerts",
        columns: [
          { key: "client", label: "Client", kind: "primary" },
          { key: "rule", label: "Rule", kind: "mono" },
          { key: "date", label: "Date", kind: "mono" },
          { key: "severity", label: "Severity", kind: "pill", tone: { Low: "neutral", Medium: "warn", High: "bad", Critical: "bad" } },
          { key: "status", label: "Status", kind: "pill", tone: { New: "warn", Investigating: "info", Escalated: "bad", "STR filed": "neutral", "Closed no action": "good" } },
        ],
        rows: [
          { client: "Offshore Holdings SA", rule: "AML-LARGE-CASH", date: "13 Aug", severity: "High", status: "Investigating" },
          { client: "Crown Cement Ltd", rule: "AML-VELOCITY", date: "12 Aug", severity: "Medium", status: "New" },
          { client: "Aberdeen Asia", rule: "AML-STRUCT", date: "11 Aug", severity: "Low", status: "Closed no action" },
        ],
      },
    ],
  },

  // ------------------------------------------------------------- FINANCE / GL
  {
    key: "finance",
    path: "/finance",
    title: "Finance & Accounting",
    group: "Enterprise",
    icon: "ledger",
    eyebrow: "Modules 05–06",
    subtitle: "Double-entry ledger sharing custody's source of truth — every custodial event auto-posts to the GL.",
    stats: [
      { key: "Journal entries (MTD)", value: "2,914", hint: "auto-posted 2,760" },
      { key: "Unposted drafts", value: "12", hint: "awaiting review", tone: "info" },
      { key: "Fee revenue (MTD)", value: "৳4.2 Cr", trend: { dir: "up", label: "+6.1%" }, tone: "accent" },
      { key: "Receivables", value: "৳1.1 Cr", hint: "৳22L overdue", tone: "gold" },
    ],
    tables: [
      {
        id: "journal",
        label: "Journal entries",
        columns: [
          { key: "entry", label: "Entry", kind: "mono" },
          { key: "date", label: "Date", kind: "mono" },
          { key: "source", label: "Source", kind: "pill", tone: { Custody: "info", Settlement: "info", "Corporate actions": "good", Fund: "neutral", Billing: "good", Manual: "neutral" } },
          { key: "narration", label: "Narration", kind: "primary" },
          { key: "debit", label: "Debit", kind: "num" },
          { key: "credit", label: "Credit", kind: "num" },
          { key: "status", label: "Status", kind: "pill", tone: { Posted: "good", Draft: "neutral", Reversed: "bad" } },
        ],
        rows: [
          { entry: "JE-024118", date: "14 Aug", source: "Billing", narration: "Custody fee — Sandhani Life", debit: 480000, credit: 480000, status: "Posted" },
          { entry: "JE-024119", date: "14 Aug", source: "Corporate actions", narration: "Dividend received — RENATA", debit: 2200000, credit: 2200000, status: "Posted" },
          { entry: "JE-024120", date: "14 Aug", source: "Settlement", narration: "Trade settlement — GP buy", debit: 15620000, credit: 15620000, status: "Posted" },
          { entry: "JE-024121", date: "14 Aug", source: "Manual", narration: "Bank charge adjustment", debit: 4200, credit: 4200, status: "Draft" },
        ],
      },
      {
        id: "invoices",
        label: "Fee invoices",
        columns: [
          { key: "invoice", label: "Invoice", kind: "mono" },
          { key: "client", label: "Client", kind: "primary" },
          { key: "period", label: "Period", kind: "mono" },
          { key: "amount", label: "Total", kind: "num" },
          { key: "due", label: "Due", kind: "mono" },
          { key: "status", label: "Status", kind: "pill", tone: { Paid: "good", Issued: "info", Overdue: "bad", Draft: "neutral" } },
        ],
        rows: [
          { invoice: "INV-2026-0812", client: "Sandhani Life", period: "Jul 2026", amount: 480000, due: "31 Aug", status: "Issued" },
          { invoice: "INV-2026-0813", client: "LR Global BD", period: "Jul 2026", amount: 610000, due: "31 Aug", status: "Paid" },
          { invoice: "INV-2026-0798", client: "Crown Cement", period: "Jun 2026", amount: 220000, due: "31 Jul", status: "Overdue" },
        ],
      },
    ],
  },
];

export const MODULE_BY_KEY = Object.fromEntries(MODULES.map((m) => [m.key, m]));

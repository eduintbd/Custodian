# Custodian ERP — Database Schema Design Spec

**Date:** 2026-08-14
**Status:** Draft
**Scope:** Complete database schema for the eduint Custodial ERP — 12 modules, 100 tables

---

## 1. Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Database engine | PostgreSQL | Strong with complex queries, JSONB support, row-level security, widely used in financial systems |
| Multi-tenancy | Single-tenant | One deployment per custodian institution; client segregation at the data level |
| Audit trail | Centralized JSONB audit log (`core_audit_log`) | Append-only table; DB triggers on critical tables auto-insert rows |
| Currency | BDT only | Multi-currency can be added later |
| Auth / RBAC | Simple roles + permissions | Maker-checker via workflow status on `core_approval_requests` |
| General Ledger | Classic double-entry (journal entries + lines) | Debit/credit lines must balance to zero per entry |
| Document storage | Metadata in DB, files in external storage | `storage_path` column points to filesystem or object storage (S3/MinIO) |
| Schema architecture | Flat unified schema | All tables in one schema; module boundaries expressed via table name prefixes |

---

## 2. Conventions

- **Table prefixes** identify the module: `core_`, `cst_`, `stl_`, `ca_`, `fund_`, `gl_`, `bil_`, `rec_`, `reg_`, `aml_`, `portal_`, `hr_`, `doc_`.
- **All tables** include `id` (BIGSERIAL PK), `created_at` (TIMESTAMPTZ DEFAULT NOW()), `updated_at` (TIMESTAMPTZ DEFAULT NOW()).
- **Soft deletes** are not used. Records that must not be removed use `status` columns (e.g., `active`/`closed`/`cancelled`). The centralized audit log captures all changes.
- **Foreign keys** use `ON DELETE RESTRICT` by default — no cascading deletes in a custodial system.
- **Enum-like columns** are stored as `VARCHAR` with CHECK constraints, not PostgreSQL ENUM types, for easier migration and evolution.
- **JSONB columns** are used sparingly for genuinely variable-structure data (report templates, matching rules, alert configs, portal instruction payloads, external statement lines).

---

## 3. Core / Cross-Cutting Tables

Shared infrastructure used by all modules.

**Prefix: `core_`**

### core_users
System users (internal staff).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| username | VARCHAR(100) | UNIQUE NOT NULL | |
| email | VARCHAR(255) | UNIQUE NOT NULL | |
| password_hash | VARCHAR(255) | NOT NULL | |
| is_active | BOOLEAN | NOT NULL DEFAULT TRUE | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### core_roles
Named roles for RBAC.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| name | VARCHAR(100) | UNIQUE NOT NULL | e.g., "settlement_officer", "compliance_head" |
| description | TEXT | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### core_permissions
Granular permissions.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| code | VARCHAR(100) | UNIQUE NOT NULL | e.g., "settlement.approve", "corporate_actions.create" |
| description | TEXT | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### core_role_permissions
Role-to-permission mapping.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| role_id | BIGINT | FK → core_roles, NOT NULL | |
| permission_id | BIGINT | FK → core_permissions, NOT NULL | |
| | | PK (role_id, permission_id) | Composite PK |

### core_user_roles
User-to-role mapping.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| user_id | BIGINT | FK → core_users, NOT NULL | |
| role_id | BIGINT | FK → core_roles, NOT NULL | |
| | | PK (user_id, role_id) | Composite PK |

### core_audit_log
Centralized, append-only audit trail. No UPDATE or DELETE allowed.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| table_name | VARCHAR(100) | NOT NULL | |
| record_id | BIGINT | NOT NULL | |
| action | VARCHAR(10) | NOT NULL CHECK (action IN ('INSERT','UPDATE','DELETE')) | |
| old_data | JSONB | | NULL for INSERT |
| new_data | JSONB | | NULL for DELETE |
| performed_by | BIGINT | FK → core_users | |
| performed_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| ip_address | INET | | |

**Index:** `(table_name, record_id)`, `(performed_by)`, `(performed_at)`

### core_approval_requests
Maker-checker workflow for any entity in any module.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| entity_type | VARCHAR(100) | NOT NULL | e.g., "stl_settlement_instructions", "cst_account_transfers" |
| entity_id | BIGINT | NOT NULL | |
| action | VARCHAR(50) | NOT NULL | e.g., "create", "approve", "cancel" |
| requested_by | BIGINT | FK → core_users, NOT NULL | |
| approved_by | BIGINT | FK → core_users | NULL until resolved |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('pending','approved','rejected')) DEFAULT 'pending' | |
| remarks | TEXT | | |
| requested_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| resolved_at | TIMESTAMPTZ | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### core_notifications
Alerts to staff and clients.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| recipient_type | VARCHAR(20) | NOT NULL CHECK (recipient_type IN ('staff','client')) | |
| recipient_id | BIGINT | NOT NULL | FK to core_users or portal_users based on type |
| channel | VARCHAR(20) | NOT NULL CHECK (channel IN ('email','sms','in_app')) | |
| subject | VARCHAR(500) | NOT NULL | |
| body | TEXT | | |
| is_read | BOOLEAN | NOT NULL DEFAULT FALSE | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### core_settings
System-wide configuration key-value store.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| key | VARCHAR(200) | UNIQUE NOT NULL | e.g., "settlement.default_cycle", "report.due_day" |
| value | TEXT | NOT NULL | |
| description | TEXT | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

---

## 4. Module 01 — Custody & Safekeeping

Enforces per-client segregation (Rule 12), dematerialised holdings mapped to CDBL BO accounts, and immutable position history.

**Prefix: `cst_`**

### cst_clients
Client master — each custodial client.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| client_code | VARCHAR(50) | UNIQUE NOT NULL | |
| name | VARCHAR(300) | NOT NULL | |
| client_type | VARCHAR(30) | NOT NULL CHECK (client_type IN ('institutional','individual','fund','foreign')) | |
| tax_id | VARCHAR(50) | | |
| incorporation_date | DATE | | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('active','suspended','closed')) DEFAULT 'active' | |
| onboarded_at | TIMESTAMPTZ | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### cst_client_contacts
Contact persons per client.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| client_id | BIGINT | FK → cst_clients, NOT NULL | |
| name | VARCHAR(300) | NOT NULL | |
| designation | VARCHAR(100) | | |
| email | VARCHAR(255) | | |
| phone | VARCHAR(50) | | |
| is_primary | BOOLEAN | NOT NULL DEFAULT FALSE | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### cst_client_agreements
Written agreement per client (Rule 13).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| client_id | BIGINT | FK → cst_clients, NOT NULL | |
| agreement_type | VARCHAR(50) | NOT NULL | e.g., "custody", "sub_custody", "tripartite" |
| effective_date | DATE | NOT NULL | |
| expiry_date | DATE | | |
| document_id | BIGINT | FK → doc_documents | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('draft','active','expired','terminated')) | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### cst_custody_accounts
Segregated custody account per client — commingling structurally impossible.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| client_id | BIGINT | FK → cst_clients, NOT NULL | |
| account_number | VARCHAR(50) | UNIQUE NOT NULL | |
| account_type | VARCHAR(30) | NOT NULL CHECK (account_type IN ('custody','beneficial_owner')) | |
| cdbl_bo_id | VARCHAR(50) | | CDBL Beneficiary Owner ID |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('active','frozen','closed')) DEFAULT 'active' | |
| opened_at | TIMESTAMPTZ | NOT NULL | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### cst_assets
Master list of securities and instruments.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| isin | VARCHAR(20) | UNIQUE | |
| ticker | VARCHAR(20) | | |
| asset_name | VARCHAR(300) | NOT NULL | |
| asset_type | VARCHAR(20) | NOT NULL CHECK (asset_type IN ('equity','bond','tbill','sukuk','mf_unit','rights')) | |
| issuer_name | VARCHAR(300) | | |
| face_value | NUMERIC(18,4) | | |
| market_id | VARCHAR(10) | CHECK (market_id IN ('DSE','CSE')) | |
| is_active | BOOLEAN | NOT NULL DEFAULT TRUE | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### cst_holdings
Current position per client per asset.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| custody_account_id | BIGINT | FK → cst_custody_accounts, NOT NULL | |
| asset_id | BIGINT | FK → cst_assets, NOT NULL | |
| total_quantity | NUMERIC(18,4) | NOT NULL DEFAULT 0 | |
| free_quantity | NUMERIC(18,4) | NOT NULL DEFAULT 0 | |
| pledged_quantity | NUMERIC(18,4) | NOT NULL DEFAULT 0 | |
| blocked_quantity | NUMERIC(18,4) | NOT NULL DEFAULT 0 | |
| lien_quantity | NUMERIC(18,4) | NOT NULL DEFAULT 0 | |
| average_cost | NUMERIC(18,4) | | |
| as_of_date | DATE | NOT NULL | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

**Unique:** `(custody_account_id, asset_id)`
**Check:** `total_quantity = free_quantity + pledged_quantity + blocked_quantity + lien_quantity`

### cst_holding_movements
Every receipt, delivery, and transfer — immutable ledger. Holdings can be reconstructed from movements at any point in time.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| custody_account_id | BIGINT | FK → cst_custody_accounts, NOT NULL | |
| asset_id | BIGINT | FK → cst_assets, NOT NULL | |
| movement_type | VARCHAR(30) | NOT NULL CHECK (movement_type IN ('receipt','delivery','transfer_in','transfer_out','pledge','release')) | |
| quantity | NUMERIC(18,4) | NOT NULL | |
| reference_type | VARCHAR(50) | | e.g., "settlement_instruction", "corporate_action", "transfer" |
| reference_id | BIGINT | | FK to the originating record |
| narration | TEXT | | |
| movement_date | DATE | NOT NULL | |
| posted_by | BIGINT | FK → core_users | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

**Index:** `(custody_account_id, asset_id, movement_date)`

### cst_pledges
Lien, pledge, and lock-in lifecycle tracking.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| custody_account_id | BIGINT | FK → cst_custody_accounts, NOT NULL | |
| asset_id | BIGINT | FK → cst_assets, NOT NULL | |
| pledge_type | VARCHAR(20) | NOT NULL CHECK (pledge_type IN ('lien','pledge','lock_in')) | |
| quantity | NUMERIC(18,4) | NOT NULL | |
| pledgee_name | VARCHAR(300) | | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('active','released')) DEFAULT 'active' | |
| pledged_at | TIMESTAMPTZ | NOT NULL | |
| released_at | TIMESTAMPTZ | | |
| released_by | BIGINT | FK → core_users | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### cst_account_transfers
BO transfer requests (intra/inter-custodian) with maker-checker.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| from_account_id | BIGINT | FK → cst_custody_accounts, NOT NULL | |
| to_account_id | BIGINT | FK → cst_custody_accounts | NULL for inter-custodian |
| asset_id | BIGINT | FK → cst_assets, NOT NULL | |
| quantity | NUMERIC(18,4) | NOT NULL | |
| transfer_type | VARCHAR(10) | NOT NULL CHECK (transfer_type IN ('intra','inter')) | |
| status | VARCHAR(30) | NOT NULL CHECK (status IN ('pending_approval','approved','executed','rejected')) DEFAULT 'pending_approval' | |
| requested_by | BIGINT | FK → core_users, NOT NULL | |
| approved_by | BIGINT | FK → core_users | |
| executed_at | TIMESTAMPTZ | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

---

## 5. Module 02 — Settlement & Clearing

Trade settlement lifecycle from instruction to DVP/RVP, ready for T+1 compression.

**Prefix: `stl_`**

### stl_brokers
Broker master.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| broker_code | VARCHAR(20) | UNIQUE NOT NULL | |
| name | VARCHAR(300) | NOT NULL | |
| exchange | VARCHAR(10) | CHECK (exchange IN ('DSE','CSE')) | |
| contact_email | VARCHAR(255) | | |
| is_active | BOOLEAN | NOT NULL DEFAULT TRUE | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### stl_settlement_instructions
Settlement instruction — central entity of the settlement pipeline.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| custody_account_id | BIGINT | FK → cst_custody_accounts, NOT NULL | |
| asset_id | BIGINT | FK → cst_assets, NOT NULL | |
| instruction_type | VARCHAR(10) | NOT NULL CHECK (instruction_type IN ('buy','sell')) | |
| quantity | NUMERIC(18,4) | NOT NULL | |
| price | NUMERIC(18,4) | NOT NULL | |
| settlement_type | VARCHAR(10) | NOT NULL CHECK (settlement_type IN ('DVP','RVP','FOP')) | |
| settlement_date | DATE | NOT NULL | |
| broker_id | BIGINT | FK → stl_brokers | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('draft','validated','matched','settled','failed','cancelled')) DEFAULT 'draft' | |
| created_by | BIGINT | FK → core_users, NOT NULL | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

**Index:** `(settlement_date, status)`

### stl_contract_notes
Broker contract notes for matching.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| broker_id | BIGINT | FK → stl_brokers, NOT NULL | |
| contract_note_number | VARCHAR(50) | NOT NULL | |
| trade_date | DATE | NOT NULL | |
| settlement_date | DATE | NOT NULL | |
| asset_id | BIGINT | FK → cst_assets, NOT NULL | |
| quantity | NUMERIC(18,4) | NOT NULL | |
| price | NUMERIC(18,4) | NOT NULL | |
| total_amount | NUMERIC(18,4) | NOT NULL | |
| matched_instruction_id | BIGINT | FK → stl_settlement_instructions | NULL until matched |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('unmatched','matched','disputed')) DEFAULT 'unmatched' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### stl_settlement_batches
Daily settlement cycle batch.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| settlement_date | DATE | NOT NULL | |
| exchange | VARCHAR(10) | NOT NULL CHECK (exchange IN ('DSE','CSE')) | |
| cycle_type | VARCHAR(5) | NOT NULL CHECK (cycle_type IN ('T2','T1')) | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('open','processing','settled','closed')) DEFAULT 'open' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### stl_batch_items
Instructions included in a settlement batch.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| batch_id | BIGINT | FK → stl_settlement_batches, NOT NULL | |
| instruction_id | BIGINT | FK → stl_settlement_instructions, NOT NULL | |
| cash_amount | NUMERIC(18,4) | NOT NULL | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('pending','settled','failed')) DEFAULT 'pending' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### stl_failed_trades
Unsettled and failed trade tracking.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| instruction_id | BIGINT | FK → stl_settlement_instructions, NOT NULL | |
| failure_reason | TEXT | NOT NULL | |
| aged_days | INTEGER | NOT NULL DEFAULT 0 | |
| follow_up_status | VARCHAR(20) | NOT NULL CHECK (follow_up_status IN ('open','escalated','resolved')) DEFAULT 'open' | |
| resolved_at | TIMESTAMPTZ | | |
| resolved_by | BIGINT | FK → core_users | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### stl_pre_settlement_checks
Position/limit/funds validation log before release.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| instruction_id | BIGINT | FK → stl_settlement_instructions, NOT NULL | |
| check_type | VARCHAR(20) | NOT NULL CHECK (check_type IN ('position','limit','funds')) | |
| result | VARCHAR(10) | NOT NULL CHECK (result IN ('pass','fail')) | |
| details | TEXT | | |
| checked_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

---

## 6. Module 03 — Corporate Actions & Income

Entitlements calculated, collected, and passed through per client. Satisfies Rule 4.

**Prefix: `ca_`**

### ca_events
Issuer declaration / corporate action event.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| asset_id | BIGINT | FK → cst_assets, NOT NULL | |
| event_type | VARCHAR(20) | NOT NULL CHECK (event_type IN ('cash_dividend','stock_dividend','bonus','rights','split','interest','merger')) | |
| announcement_date | DATE | | |
| record_date | DATE | NOT NULL | |
| ex_date | DATE | | |
| payment_date | DATE | | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('announced','confirmed','processing','completed','cancelled')) DEFAULT 'announced' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### ca_event_details
Event-specific parameters (key-value to handle varying event types).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| event_id | BIGINT | FK → ca_events, NOT NULL | |
| param_key | VARCHAR(50) | NOT NULL | e.g., "dividend_per_share", "bonus_ratio", "split_ratio" |
| param_value | VARCHAR(100) | NOT NULL | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

**Unique:** `(event_id, param_key)`

### ca_entitlements
Per-client calculated entitlement from a corporate action.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| event_id | BIGINT | FK → ca_events, NOT NULL | |
| custody_account_id | BIGINT | FK → cst_custody_accounts, NOT NULL | |
| holding_quantity_on_record_date | NUMERIC(18,4) | NOT NULL | |
| entitled_quantity | NUMERIC(18,4) | | For stock events |
| entitled_amount | NUMERIC(18,4) | | For cash events |
| tax_amount | NUMERIC(18,4) | DEFAULT 0 | |
| net_amount | NUMERIC(18,4) | | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('calculated','approved','paid','credited')) DEFAULT 'calculated' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

**Unique:** `(event_id, custody_account_id)`

### ca_rights_elections
Client instruction for voluntary actions (rights, offers).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| entitlement_id | BIGINT | FK → ca_entitlements, NOT NULL | |
| election_type | VARCHAR(20) | NOT NULL CHECK (election_type IN ('subscribe','renounce','partial')) | |
| elected_quantity | NUMERIC(18,4) | NOT NULL | |
| subscription_amount | NUMERIC(18,4) | | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('pending','submitted','allotted','lapsed')) DEFAULT 'pending' | |
| instructed_by | BIGINT | FK → core_users | |
| instructed_at | TIMESTAMPTZ | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### ca_income_distributions
Actual pass-through of income to client (Rule 4(2)).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| entitlement_id | BIGINT | FK → ca_entitlements, NOT NULL | |
| distribution_type | VARCHAR(20) | NOT NULL CHECK (distribution_type IN ('dividend','interest','bonus_shares','rights_shares')) | |
| amount | NUMERIC(18,4) | | For cash distributions |
| shares_credited | NUMERIC(18,4) | | For stock distributions |
| distributed_at | TIMESTAMPTZ | NOT NULL | |
| journal_entry_id | BIGINT | FK → gl_journal_entries | NULL for stock-only distributions |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### ca_tax_deductions
Per-client tax withholding record.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| entitlement_id | BIGINT | FK → ca_entitlements, NOT NULL | |
| tax_type | VARCHAR(20) | NOT NULL CHECK (tax_type IN ('withholding','capital_gains')) | |
| gross_amount | NUMERIC(18,4) | NOT NULL | |
| tax_rate | NUMERIC(8,4) | NOT NULL | |
| tax_amount | NUMERIC(18,4) | NOT NULL | |
| net_amount | NUMERIC(18,4) | NOT NULL | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### ca_event_diary
Calendar of upcoming events and alert tracking.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| event_id | BIGINT | FK → ca_events, NOT NULL | |
| diary_date | DATE | NOT NULL | |
| diary_type | VARCHAR(20) | NOT NULL CHECK (diary_type IN ('record_date','ex_date','payment_date','deadline')) | |
| alert_sent | BOOLEAN | NOT NULL DEFAULT FALSE | |
| alert_sent_at | TIMESTAMPTZ | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

---

## 7. Module 04 — Fund Custody & Cash Control

Implements the Mutual Fund Rules 2025 — custodian holds fund cash, independent of trustee.

**Prefix: `fund_`**

### fund_amcs
Asset management company master.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| name | VARCHAR(300) | NOT NULL | |
| licence_number | VARCHAR(50) | | |
| contact_email | VARCHAR(255) | | |
| is_active | BOOLEAN | NOT NULL DEFAULT TRUE | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### fund_trustees
Trustee entity master.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| name | VARCHAR(300) | NOT NULL | |
| licence_number | VARCHAR(50) | | |
| contact_email | VARCHAR(255) | | |
| is_active | BOOLEAN | NOT NULL DEFAULT TRUE | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### fund_funds
Mutual fund / collective investment scheme master.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| fund_name | VARCHAR(300) | NOT NULL | |
| fund_code | VARCHAR(50) | UNIQUE NOT NULL | |
| fund_type | VARCHAR(20) | NOT NULL CHECK (fund_type IN ('open_end','closed_end','etf')) | |
| amc_id | BIGINT | FK → fund_amcs, NOT NULL | |
| trustee_id | BIGINT | FK → fund_trustees, NOT NULL | |
| inception_date | DATE | | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('active','suspended','wound_up')) DEFAULT 'active' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### fund_bank_accounts
Custodian-controlled pooled fund bank accounts (MF 2025).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| fund_id | BIGINT | FK → fund_funds, NOT NULL | |
| bank_name | VARCHAR(300) | NOT NULL | |
| account_number | VARCHAR(50) | NOT NULL | |
| account_type | VARCHAR(20) | NOT NULL CHECK (account_type IN ('settlement','income','subscription')) | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('active','frozen','closed')) DEFAULT 'active' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### fund_cash_transactions
Cash movements in/out of fund accounts.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| fund_bank_account_id | BIGINT | FK → fund_bank_accounts, NOT NULL | |
| transaction_type | VARCHAR(30) | NOT NULL CHECK (transaction_type IN ('subscription_inflow','redemption_outflow','trade_settlement','dividend_received','expense_payment','fee_deduction')) | |
| amount | NUMERIC(18,4) | NOT NULL | |
| counterparty | VARCHAR(300) | | |
| reference | VARCHAR(100) | | |
| transaction_date | DATE | NOT NULL | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('pending','approved','executed')) DEFAULT 'pending' | |
| approved_by | BIGINT | FK → core_users | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### fund_nav_calculations
Daily/periodic NAV computation.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| fund_id | BIGINT | FK → fund_funds, NOT NULL | |
| nav_date | DATE | NOT NULL | |
| total_assets | NUMERIC(18,4) | NOT NULL | |
| total_liabilities | NUMERIC(18,4) | NOT NULL | |
| net_assets | NUMERIC(18,4) | NOT NULL | |
| units_outstanding | NUMERIC(18,4) | NOT NULL | |
| nav_per_unit | NUMERIC(18,6) | NOT NULL | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('draft','approved','published')) DEFAULT 'draft' | |
| calculated_by | BIGINT | FK → core_users | |
| approved_by | BIGINT | FK → core_users | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

**Unique:** `(fund_id, nav_date)`

### fund_nav_line_items
Breakdown of NAV components.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| nav_calculation_id | BIGINT | FK → fund_nav_calculations, NOT NULL | |
| line_type | VARCHAR(30) | NOT NULL CHECK (line_type IN ('holding_valuation','accrued_income','receivable','payable','expense_provision','management_fee')) | |
| description | TEXT | | |
| amount | NUMERIC(18,4) | NOT NULL | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### fund_unit_holders
Unit-holder register.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| fund_id | BIGINT | FK → fund_funds, NOT NULL | |
| holder_name | VARCHAR(300) | NOT NULL | |
| holder_type | VARCHAR(20) | NOT NULL CHECK (holder_type IN ('individual','institutional')) | |
| tax_id | VARCHAR(50) | | |
| units_held | NUMERIC(18,4) | NOT NULL DEFAULT 0 | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('active','redeemed')) DEFAULT 'active' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### fund_unit_transactions
Subscriptions and redemptions.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| fund_id | BIGINT | FK → fund_funds, NOT NULL | |
| unit_holder_id | BIGINT | FK → fund_unit_holders, NOT NULL | |
| transaction_type | VARCHAR(20) | NOT NULL CHECK (transaction_type IN ('subscription','redemption','switch')) | |
| units | NUMERIC(18,4) | NOT NULL | |
| price_per_unit | NUMERIC(18,6) | NOT NULL | |
| amount | NUMERIC(18,4) | NOT NULL | |
| transaction_date | DATE | NOT NULL | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('pending','approved','executed')) DEFAULT 'pending' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### fund_investment_limits
Mandate/concentration limits per fund.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| fund_id | BIGINT | FK → fund_funds, NOT NULL | |
| limit_type | VARCHAR(30) | NOT NULL CHECK (limit_type IN ('single_issuer','sector','asset_class','instrument_type')) | |
| limit_target | VARCHAR(100) | NOT NULL | e.g., sector name, issuer name |
| max_percentage | NUMERIC(8,4) | | |
| max_amount | NUMERIC(18,4) | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### fund_limit_breaches
Automated limit-check results.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| fund_id | BIGINT | FK → fund_funds, NOT NULL | |
| limit_id | BIGINT | FK → fund_investment_limits, NOT NULL | |
| breach_date | DATE | NOT NULL | |
| current_exposure | NUMERIC(18,4) | NOT NULL | |
| limit_value | NUMERIC(18,4) | NOT NULL | |
| breach_percentage | NUMERIC(8,4) | NOT NULL | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('open','acknowledged','resolved')) DEFAULT 'open' | |
| resolved_by | BIGINT | FK → core_users | |
| resolved_at | TIMESTAMPTZ | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### fund_expenses
Fund-level fee and expense tracking.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| fund_id | BIGINT | FK → fund_funds, NOT NULL | |
| expense_type | VARCHAR(20) | NOT NULL CHECK (expense_type IN ('management_fee','custodian_fee','audit_fee','trustee_fee','other')) | |
| amount | NUMERIC(18,4) | NOT NULL | |
| period_from | DATE | NOT NULL | |
| period_to | DATE | NOT NULL | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('accrued','paid')) DEFAULT 'accrued' | |
| journal_entry_id | BIGINT | FK → gl_journal_entries | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### fund_distributions
Dividend/redemption pay-outs to unit-holders.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| fund_id | BIGINT | FK → fund_funds, NOT NULL | |
| distribution_type | VARCHAR(20) | NOT NULL CHECK (distribution_type IN ('dividend','redemption')) | |
| record_date | DATE | NOT NULL | |
| payment_date | DATE | | |
| amount_per_unit | NUMERIC(18,6) | NOT NULL | |
| total_amount | NUMERIC(18,4) | NOT NULL | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('declared','approved','paid')) DEFAULT 'declared' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

---

## 8. Module 05 — General Ledger

Double-entry accounting core. Every custodial event auto-posts here.

**Prefix: `gl_`**

### gl_chart_of_accounts
Chart of accounts tree (self-referencing hierarchy).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| account_code | VARCHAR(20) | UNIQUE NOT NULL | |
| account_name | VARCHAR(200) | NOT NULL | |
| account_type | VARCHAR(20) | NOT NULL CHECK (account_type IN ('asset','liability','equity','revenue','expense')) | |
| parent_id | BIGINT | FK → gl_chart_of_accounts | NULL for root accounts |
| is_header | BOOLEAN | NOT NULL DEFAULT FALSE | TRUE = group/header, FALSE = posting account |
| is_active | BOOLEAN | NOT NULL DEFAULT TRUE | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### gl_fiscal_periods
Financial year and period definitions.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| fiscal_year | INTEGER | NOT NULL | e.g., 2026 |
| period_number | INTEGER | NOT NULL | 1-12 |
| period_name | VARCHAR(50) | NOT NULL | e.g., "Jul 2026" |
| start_date | DATE | NOT NULL | |
| end_date | DATE | NOT NULL | |
| status | VARCHAR(10) | NOT NULL CHECK (status IN ('open','closed','locked')) DEFAULT 'open' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

**Unique:** `(fiscal_year, period_number)`

### gl_journal_entries
Journal entry header. Debit/credit lines must balance.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| entry_number | VARCHAR(30) | UNIQUE NOT NULL | Auto-generated sequence |
| entry_date | DATE | NOT NULL | |
| fiscal_period_id | BIGINT | FK → gl_fiscal_periods, NOT NULL | |
| source_module | VARCHAR(30) | CHECK (source_module IN ('custody','settlement','corporate_actions','fund','billing','manual')) | |
| source_reference_id | BIGINT | | FK to the originating record in the source module |
| narration | TEXT | | |
| status | VARCHAR(10) | NOT NULL CHECK (status IN ('draft','posted','reversed')) DEFAULT 'draft' | |
| posted_by | BIGINT | FK → core_users | |
| posted_at | TIMESTAMPTZ | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### gl_journal_lines
Debit/credit lines — must balance to zero per journal entry.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| journal_entry_id | BIGINT | FK → gl_journal_entries, NOT NULL | |
| account_id | BIGINT | FK → gl_chart_of_accounts, NOT NULL | |
| debit_amount | NUMERIC(18,4) | NOT NULL DEFAULT 0 | |
| credit_amount | NUMERIC(18,4) | NOT NULL DEFAULT 0 | |
| narration | TEXT | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

**Check:** `debit_amount >= 0 AND credit_amount >= 0 AND (debit_amount = 0 OR credit_amount = 0)`
**Trigger:** On `gl_journal_entries` status change to `posted`, verify SUM(debit_amount) = SUM(credit_amount) for that entry.

### gl_account_balances
Materialised period-end balances for fast reporting.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| account_id | BIGINT | FK → gl_chart_of_accounts, NOT NULL | |
| fiscal_period_id | BIGINT | FK → gl_fiscal_periods, NOT NULL | |
| opening_balance | NUMERIC(18,4) | NOT NULL DEFAULT 0 | |
| total_debits | NUMERIC(18,4) | NOT NULL DEFAULT 0 | |
| total_credits | NUMERIC(18,4) | NOT NULL DEFAULT 0 | |
| closing_balance | NUMERIC(18,4) | NOT NULL DEFAULT 0 | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

**Unique:** `(account_id, fiscal_period_id)`

### gl_cost_centres
Cost centre / department master.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| code | VARCHAR(20) | UNIQUE NOT NULL | |
| name | VARCHAR(200) | NOT NULL | |
| is_active | BOOLEAN | NOT NULL DEFAULT TRUE | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### gl_budget_lines
Departmental budgets per account per period.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| account_id | BIGINT | FK → gl_chart_of_accounts, NOT NULL | |
| fiscal_period_id | BIGINT | FK → gl_fiscal_periods, NOT NULL | |
| cost_centre_id | BIGINT | FK → gl_cost_centres, NOT NULL | |
| budgeted_amount | NUMERIC(18,4) | NOT NULL | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

---

## 9. Module 06 — Billing & Fees

Tiered custody-fee calculation, invoicing, and receivables per client.

**Prefix: `bil_`**

### bil_fee_schedules
Fee structure templates.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| schedule_name | VARCHAR(200) | NOT NULL | |
| fee_type | VARCHAR(30) | NOT NULL CHECK (fee_type IN ('custody','safekeeping','transaction','account_maintenance')) | |
| calculation_method | VARCHAR(20) | NOT NULL CHECK (calculation_method IN ('flat','percentage','tiered')) | |
| is_active | BOOLEAN | NOT NULL DEFAULT TRUE | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### bil_fee_tiers
Tier breakpoints for tiered fee schedules.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| fee_schedule_id | BIGINT | FK → bil_fee_schedules, NOT NULL | |
| tier_from | NUMERIC(18,4) | NOT NULL | |
| tier_to | NUMERIC(18,4) | | NULL for the highest tier (unlimited) |
| rate | NUMERIC(8,6) | | Percentage rate |
| flat_amount | NUMERIC(18,4) | | Flat fee for this tier |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### bil_client_fee_assignments
Which fee schedule applies to which client.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| client_id | BIGINT | FK → cst_clients, NOT NULL | |
| fee_schedule_id | BIGINT | FK → bil_fee_schedules, NOT NULL | |
| effective_from | DATE | NOT NULL | |
| effective_to | DATE | | NULL = currently active |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### bil_invoices
Generated invoices.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| client_id | BIGINT | FK → cst_clients, NOT NULL | |
| invoice_number | VARCHAR(30) | UNIQUE NOT NULL | |
| billing_period_from | DATE | NOT NULL | |
| billing_period_to | DATE | NOT NULL | |
| subtotal | NUMERIC(18,4) | NOT NULL | |
| tax_amount | NUMERIC(18,4) | NOT NULL DEFAULT 0 | |
| total_amount | NUMERIC(18,4) | NOT NULL | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('draft','issued','paid','overdue','cancelled')) DEFAULT 'draft' | |
| issued_at | TIMESTAMPTZ | | |
| due_date | DATE | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### bil_invoice_lines
Invoice line items.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| invoice_id | BIGINT | FK → bil_invoices, NOT NULL | |
| fee_type | VARCHAR(30) | NOT NULL | |
| description | TEXT | | |
| quantity | NUMERIC(18,4) | NOT NULL DEFAULT 1 | |
| unit_price | NUMERIC(18,4) | NOT NULL | |
| line_amount | NUMERIC(18,4) | NOT NULL | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### bil_payments
Payment receipts against invoices.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| invoice_id | BIGINT | FK → bil_invoices, NOT NULL | |
| payment_date | DATE | NOT NULL | |
| amount | NUMERIC(18,4) | NOT NULL | |
| payment_method | VARCHAR(20) | NOT NULL CHECK (payment_method IN ('bank_transfer','cheque','adjustment')) | |
| reference_number | VARCHAR(100) | | |
| received_by | BIGINT | FK → core_users | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### bil_accruals
Fee accruals not yet invoiced.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| client_id | BIGINT | FK → cst_clients, NOT NULL | |
| fee_schedule_id | BIGINT | FK → bil_fee_schedules, NOT NULL | |
| accrual_period_from | DATE | NOT NULL | |
| accrual_period_to | DATE | NOT NULL | |
| accrued_amount | NUMERIC(18,4) | NOT NULL | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('accrued','invoiced','reversed')) DEFAULT 'accrued' | |
| journal_entry_id | BIGINT | FK → gl_journal_entries | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

---

## 10. Module 07 — Reconciliation Engine

Three-way matching across CDBL, brokers, and banks.

**Prefix: `rec_`**

### rec_matching_rules
Configurable auto-matching rules.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| recon_type | VARCHAR(20) | NOT NULL CHECK (recon_type IN ('securities','cash','trade')) | |
| rule_name | VARCHAR(200) | NOT NULL | |
| match_fields | JSONB | NOT NULL | Fields to compare |
| tolerance_amount | NUMERIC(18,4) | DEFAULT 0 | |
| tolerance_quantity | NUMERIC(18,4) | DEFAULT 0 | |
| priority | INTEGER | NOT NULL DEFAULT 0 | Higher = applied first |
| is_active | BOOLEAN | NOT NULL DEFAULT TRUE | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### rec_reconciliation_runs
A reconciliation execution.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| recon_type | VARCHAR(20) | NOT NULL CHECK (recon_type IN ('securities','cash','trade')) | |
| recon_date | DATE | NOT NULL | |
| status | VARCHAR(30) | NOT NULL CHECK (status IN ('running','completed','completed_with_breaks')) DEFAULT 'running' | |
| started_by | BIGINT | FK → core_users, NOT NULL | |
| started_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| completed_at | TIMESTAMPTZ | | |

### rec_external_statements
Imported depository/broker/bank files.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| source_type | VARCHAR(10) | NOT NULL CHECK (source_type IN ('cdbl','broker','bank')) | |
| source_name | VARCHAR(200) | NOT NULL | |
| file_name | VARCHAR(300) | NOT NULL | |
| statement_date | DATE | NOT NULL | |
| imported_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| imported_by | BIGINT | FK → core_users, NOT NULL | |
| record_count | INTEGER | NOT NULL DEFAULT 0 | |

### rec_external_statement_lines
Parsed rows from imported files. JSONB for varying formats.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| statement_id | BIGINT | FK → rec_external_statements, NOT NULL | |
| line_data | JSONB | NOT NULL | Raw parsed data in native format |
| account_reference | VARCHAR(100) | | Extracted for matching |
| asset_reference | VARCHAR(100) | | Extracted for matching |
| quantity | NUMERIC(18,4) | | Extracted for matching |
| amount | NUMERIC(18,4) | | Extracted for matching |
| match_status | VARCHAR(20) | NOT NULL CHECK (match_status IN ('unmatched','matched','disputed')) DEFAULT 'unmatched' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### rec_match_results
Matched pairs from a reconciliation run.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| recon_run_id | BIGINT | FK → rec_reconciliation_runs, NOT NULL | |
| internal_entity_type | VARCHAR(30) | NOT NULL | "holding", "cash_balance", "instruction" |
| internal_entity_id | BIGINT | NOT NULL | |
| external_line_id | BIGINT | FK → rec_external_statement_lines, NOT NULL | |
| match_rule_id | BIGINT | FK → rec_matching_rules | |
| match_confidence | VARCHAR(10) | NOT NULL CHECK (match_confidence IN ('auto','manual')) | |
| matched_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### rec_breaks
Unmatched / disputed items.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| recon_run_id | BIGINT | FK → rec_reconciliation_runs, NOT NULL | |
| break_type | VARCHAR(30) | NOT NULL CHECK (break_type IN ('quantity_mismatch','missing_internal','missing_external','amount_mismatch')) | |
| internal_entity_type | VARCHAR(30) | | |
| internal_entity_id | BIGINT | | |
| external_line_id | BIGINT | FK → rec_external_statement_lines | |
| difference_quantity | NUMERIC(18,4) | | |
| difference_amount | NUMERIC(18,4) | | |
| root_cause_tag | VARCHAR(100) | | For trend analysis |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('open','investigating','escalated','resolved')) DEFAULT 'open' | |
| assigned_to | BIGINT | FK → core_users | |
| resolved_by | BIGINT | FK → core_users | |
| resolved_at | TIMESTAMPTZ | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### rec_break_comments
Investigation trail on breaks.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| break_id | BIGINT | FK → rec_breaks, NOT NULL | |
| comment | TEXT | NOT NULL | |
| commented_by | BIGINT | FK → core_users, NOT NULL | |
| commented_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

---

## 11. Module 08 — Regulatory Reporting

BSEC Rule 15 filings, Bangladesh Bank returns, board/MIS reports.

**Prefix: `reg_`**

### reg_report_templates
Report format definitions. JSONB config for evolving layouts.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| template_code | VARCHAR(50) | UNIQUE NOT NULL | |
| template_name | VARCHAR(200) | NOT NULL | |
| report_type | VARCHAR(30) | NOT NULL CHECK (report_type IN ('rule_15_monthly','holdings','transactions','fx_repatriation','ad_hoc','board_mis')) | |
| regulator | VARCHAR(20) | NOT NULL CHECK (regulator IN ('bsec','bangladesh_bank','internal')) | |
| output_format | VARCHAR(10) | NOT NULL CHECK (output_format IN ('pdf','xlsx','csv','xml')) | |
| template_config | JSONB | | Column definitions, filters, grouping |
| version | INTEGER | NOT NULL DEFAULT 1 | |
| is_active | BOOLEAN | NOT NULL DEFAULT TRUE | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### reg_filing_calendar
Scheduled filing deadlines with automated reminders.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| template_id | BIGINT | FK → reg_report_templates, NOT NULL | |
| filing_period_label | VARCHAR(50) | NOT NULL | e.g., "Jul 2026" |
| period_from | DATE | NOT NULL | |
| period_to | DATE | NOT NULL | |
| due_date | DATE | NOT NULL | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('upcoming','in_progress','submitted','overdue')) DEFAULT 'upcoming' | |
| reminder_sent_at | TIMESTAMPTZ | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### reg_report_runs
Generated report instance.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| template_id | BIGINT | FK → reg_report_templates, NOT NULL | |
| filing_calendar_id | BIGINT | FK → reg_filing_calendar | NULL for ad-hoc reports |
| client_id | BIGINT | FK → cst_clients | NULL for aggregate reports |
| report_period_from | DATE | NOT NULL | |
| report_period_to | DATE | NOT NULL | |
| generated_by | BIGINT | FK → core_users, NOT NULL | |
| generated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('draft','validated','submitted','rejected')) DEFAULT 'draft' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### reg_report_validation_errors
Pre-submission data validation results.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| report_run_id | BIGINT | FK → reg_report_runs, NOT NULL | |
| error_type | VARCHAR(30) | NOT NULL CHECK (error_type IN ('missing_data','mismatch','threshold_breach')) | |
| field_name | VARCHAR(100) | | |
| description | TEXT | NOT NULL | |
| severity | VARCHAR(10) | NOT NULL CHECK (severity IN ('warning','error')) | |
| resolved | BOOLEAN | NOT NULL DEFAULT FALSE | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### reg_submissions
Actual filing record with acknowledgement.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| report_run_id | BIGINT | FK → reg_report_runs, NOT NULL | |
| submitted_to | VARCHAR(20) | NOT NULL CHECK (submitted_to IN ('bsec','bangladesh_bank')) | |
| submission_method | VARCHAR(20) | NOT NULL CHECK (submission_method IN ('portal','email','physical')) | |
| submission_reference | VARCHAR(100) | | |
| submitted_by | BIGINT | FK → core_users, NOT NULL | |
| submitted_at | TIMESTAMPTZ | NOT NULL | |
| acknowledgement_reference | VARCHAR(100) | | |
| document_id | BIGINT | FK → doc_documents | Archived copy of filed report |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

---

## 12. Module 09 — AML/KYC & Compliance

KYC onboarding, sanctions screening, AML surveillance, case management, STR filing.

**Prefix: `aml_`**

### aml_kyc_profiles
Client KYC record with risk rating and review cycle.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| client_id | BIGINT | FK → cst_clients, UNIQUE NOT NULL | One profile per client |
| kyc_status | VARCHAR(20) | NOT NULL CHECK (kyc_status IN ('pending','verified','expired','rejected')) DEFAULT 'pending' | |
| risk_rating | VARCHAR(10) | NOT NULL CHECK (risk_rating IN ('low','medium','high')) DEFAULT 'medium' | |
| verification_method | VARCHAR(10) | CHECK (verification_method IN ('manual','e_kyc')) | |
| verified_by | BIGINT | FK → core_users | |
| verified_at | TIMESTAMPTZ | | |
| next_review_date | DATE | | Drives periodic re-screening |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### aml_kyc_documents
KYC documents collected per client.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| kyc_profile_id | BIGINT | FK → aml_kyc_profiles, NOT NULL | |
| document_type | VARCHAR(30) | NOT NULL CHECK (document_type IN ('national_id','passport','tin','trade_licence','board_resolution','proof_of_address')) | |
| document_number | VARCHAR(100) | | |
| expiry_date | DATE | | |
| document_id | BIGINT | FK → doc_documents | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('collected','verified','expired')) DEFAULT 'collected' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### aml_screening_runs
Sanctions/PEP screening execution.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| kyc_profile_id | BIGINT | FK → aml_kyc_profiles, NOT NULL | |
| screening_type | VARCHAR(20) | NOT NULL CHECK (screening_type IN ('onboarding','periodic','triggered')) | |
| screened_against | VARCHAR(20) | NOT NULL CHECK (screened_against IN ('sanctions_list','pep_list','adverse_media')) | |
| result | VARCHAR(20) | NOT NULL CHECK (result IN ('clear','hit','false_positive')) | |
| screened_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### aml_screening_hits
Individual hits from a screening run. Preserved regardless of disposition.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| screening_run_id | BIGINT | FK → aml_screening_runs, NOT NULL | |
| matched_name | VARCHAR(300) | NOT NULL | |
| matched_list | VARCHAR(200) | NOT NULL | |
| match_score | NUMERIC(5,2) | | |
| disposition | VARCHAR(20) | NOT NULL CHECK (disposition IN ('pending_review','confirmed_match','false_positive')) DEFAULT 'pending_review' | |
| reviewed_by | BIGINT | FK → core_users | |
| reviewed_at | TIMESTAMPTZ | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### aml_alert_rules
Configurable AML monitoring rules. JSONB config for flexible thresholds.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| rule_code | VARCHAR(50) | UNIQUE NOT NULL | |
| rule_name | VARCHAR(200) | NOT NULL | |
| description | TEXT | | |
| rule_config | JSONB | NOT NULL | Thresholds, patterns, conditions |
| is_active | BOOLEAN | NOT NULL DEFAULT TRUE | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### aml_transaction_alerts
Rule-based AML surveillance alerts.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| alert_rule_code | VARCHAR(50) | NOT NULL | |
| alert_rule_description | TEXT | | |
| client_id | BIGINT | FK → cst_clients, NOT NULL | |
| triggered_by_entity_type | VARCHAR(30) | NOT NULL | "settlement_instruction", "cash_transaction", "holding_movement" |
| triggered_by_entity_id | BIGINT | NOT NULL | |
| alert_date | DATE | NOT NULL | |
| severity | VARCHAR(10) | NOT NULL CHECK (severity IN ('low','medium','high','critical')) | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('new','investigating','escalated','closed_no_action','str_filed')) DEFAULT 'new' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### aml_cases
Investigation case management.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| case_number | VARCHAR(30) | UNIQUE NOT NULL | |
| client_id | BIGINT | FK → cst_clients, NOT NULL | |
| case_type | VARCHAR(30) | NOT NULL CHECK (case_type IN ('kyc_review','transaction_alert','regulator_query','internal_escalation')) | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('open','investigating','pending_info','closed','str_filed')) DEFAULT 'open' | |
| priority | VARCHAR(10) | NOT NULL CHECK (priority IN ('low','medium','high','critical')) DEFAULT 'medium' | |
| assigned_to | BIGINT | FK → core_users | |
| opened_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| closed_at | TIMESTAMPTZ | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### aml_case_alerts
Alerts linked to a case (many-to-many).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| case_id | BIGINT | FK → aml_cases, NOT NULL | |
| alert_id | BIGINT | FK → aml_transaction_alerts, NOT NULL | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

**Unique:** `(case_id, alert_id)`

### aml_case_notes
Investigation notes and timeline.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| case_id | BIGINT | FK → aml_cases, NOT NULL | |
| note | TEXT | NOT NULL | |
| noted_by | BIGINT | FK → core_users, NOT NULL | |
| noted_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### aml_str_filings
Suspicious Transaction Reports filed to BFIU.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| case_id | BIGINT | FK → aml_cases, NOT NULL | |
| client_id | BIGINT | FK → cst_clients, NOT NULL | |
| filing_reference | VARCHAR(100) | | |
| filed_to | VARCHAR(10) | NOT NULL DEFAULT 'bfiu' | |
| filed_by | BIGINT | FK → core_users, NOT NULL | |
| filed_at | TIMESTAMPTZ | NOT NULL | |
| document_id | BIGINT | FK → doc_documents | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

---

## 13. Module 10 — Client & Investor Portal

External-facing portal for clients, FPI/NRB servicing.

**Prefix: `portal_`**

### portal_users
External portal user accounts. Separate from core_users (staff).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| client_id | BIGINT | FK → cst_clients, NOT NULL | |
| username | VARCHAR(100) | UNIQUE NOT NULL | |
| email | VARCHAR(255) | UNIQUE NOT NULL | |
| password_hash | VARCHAR(255) | NOT NULL | |
| is_active | BOOLEAN | NOT NULL DEFAULT TRUE | |
| last_login_at | TIMESTAMPTZ | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### portal_sessions
Login session tracking.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| portal_user_id | BIGINT | FK → portal_users, NOT NULL | |
| session_token | VARCHAR(500) | UNIQUE NOT NULL | |
| ip_address | INET | | |
| login_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| expires_at | TIMESTAMPTZ | NOT NULL | |

### portal_instructions
Client-submitted instructions via the portal. JSONB payload for varying instruction types.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| portal_user_id | BIGINT | FK → portal_users, NOT NULL | |
| instruction_type | VARCHAR(30) | NOT NULL CHECK (instruction_type IN ('settlement','transfer','rights_election','information_request')) | |
| payload | JSONB | NOT NULL | Instruction-specific data |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('submitted','received','processing','completed','rejected')) DEFAULT 'submitted' | |
| submitted_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| processed_by | BIGINT | FK → core_users | |
| processed_at | TIMESTAMPTZ | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### portal_statement_requests
On-demand statement requests.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| portal_user_id | BIGINT | FK → portal_users, NOT NULL | |
| statement_type | VARCHAR(20) | NOT NULL CHECK (statement_type IN ('holdings','transactions','tax')) | |
| period_from | DATE | NOT NULL | |
| period_to | DATE | NOT NULL | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('requested','generating','ready','downloaded')) DEFAULT 'requested' | |
| document_id | BIGINT | FK → doc_documents | Generated statement file |
| requested_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### portal_fpi_accounts
Foreign portfolio investor / NRB account tracking.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| client_id | BIGINT | FK → cst_clients, NOT NULL | |
| nita_reference | VARCHAR(50) | | |
| fc_account_number | VARCHAR(50) | | |
| bank_name | VARCHAR(300) | | |
| account_type | VARCHAR(10) | NOT NULL CHECK (account_type IN ('nita','fc')) | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('active','closed')) DEFAULT 'active' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### portal_remittances
Inward/outward FX remittance records.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| fpi_account_id | BIGINT | FK → portal_fpi_accounts, NOT NULL | |
| remittance_type | VARCHAR(20) | NOT NULL CHECK (remittance_type IN ('inward','outward','repatriation')) | |
| amount | NUMERIC(18,4) | NOT NULL | |
| purpose | TEXT | | |
| bank_reference | VARCHAR(100) | | |
| remittance_date | DATE | NOT NULL | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('pending','completed','rejected')) DEFAULT 'pending' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

---

## 14. Module 11 — HR & Payroll

Staff records, payroll, leave, and attendance.

**Prefix: `hr_`**

### hr_employees
Staff master. Links to core_users for system access.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| user_id | BIGINT | FK → core_users, UNIQUE | NULL if employee has no system access |
| employee_code | VARCHAR(20) | UNIQUE NOT NULL | |
| full_name | VARCHAR(300) | NOT NULL | |
| designation | VARCHAR(100) | | |
| department_id | BIGINT | FK → gl_cost_centres | Reuses cost centres as departments |
| date_of_joining | DATE | NOT NULL | |
| date_of_leaving | DATE | | |
| employment_status | VARCHAR(20) | NOT NULL CHECK (employment_status IN ('active','on_leave','terminated')) DEFAULT 'active' | |
| reporting_to | BIGINT | FK → hr_employees | Self-referencing hierarchy |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### hr_salary_structures
Salary component definitions.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| structure_name | VARCHAR(200) | NOT NULL | |
| is_active | BOOLEAN | NOT NULL DEFAULT TRUE | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### hr_salary_components
Components within a salary structure.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| salary_structure_id | BIGINT | FK → hr_salary_structures, NOT NULL | |
| component_name | VARCHAR(50) | NOT NULL | e.g., "basic", "house_rent", "medical", "transport", "bonus" |
| component_type | VARCHAR(20) | NOT NULL CHECK (component_type IN ('earning','deduction')) | |
| calculation_method | VARCHAR(30) | NOT NULL CHECK (calculation_method IN ('fixed','percentage_of_basic')) | |
| default_amount | NUMERIC(18,4) | | |
| default_percentage | NUMERIC(8,4) | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### hr_employee_salaries
Employee's assigned salary structure.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| employee_id | BIGINT | FK → hr_employees, NOT NULL | |
| salary_structure_id | BIGINT | FK → hr_salary_structures, NOT NULL | |
| basic_salary | NUMERIC(18,4) | NOT NULL | |
| effective_from | DATE | NOT NULL | |
| effective_to | DATE | | NULL = currently active |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### hr_payroll_runs
Monthly payroll execution.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| payroll_month | INTEGER | NOT NULL | 1-12 |
| payroll_year | INTEGER | NOT NULL | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('draft','calculated','approved','paid')) DEFAULT 'draft' | |
| calculated_by | BIGINT | FK → core_users | |
| approved_by | BIGINT | FK → core_users | |
| total_gross | NUMERIC(18,4) | | |
| total_deductions | NUMERIC(18,4) | | |
| total_net | NUMERIC(18,4) | | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

**Unique:** `(payroll_month, payroll_year)`

### hr_payroll_lines
Per-employee payroll breakdown.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| payroll_run_id | BIGINT | FK → hr_payroll_runs, NOT NULL | |
| employee_id | BIGINT | FK → hr_employees, NOT NULL | |
| component_id | BIGINT | FK → hr_salary_components, NOT NULL | |
| amount | NUMERIC(18,4) | NOT NULL | |
| is_deduction | BOOLEAN | NOT NULL DEFAULT FALSE | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### hr_leave_types
Leave type definitions.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| leave_name | VARCHAR(50) | UNIQUE NOT NULL | e.g., "annual", "sick", "casual", "maternity" |
| max_days_per_year | INTEGER | NOT NULL | |
| is_paid | BOOLEAN | NOT NULL DEFAULT TRUE | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### hr_leave_balances
Current leave balance per employee per year.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| employee_id | BIGINT | FK → hr_employees, NOT NULL | |
| leave_type_id | BIGINT | FK → hr_leave_types, NOT NULL | |
| year | INTEGER | NOT NULL | |
| entitled_days | INTEGER | NOT NULL | |
| used_days | INTEGER | NOT NULL DEFAULT 0 | |
| remaining_days | INTEGER | NOT NULL | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

**Unique:** `(employee_id, leave_type_id, year)`
**Check:** `remaining_days = entitled_days - used_days`

### hr_leave_requests
Leave applications with approval workflow.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| employee_id | BIGINT | FK → hr_employees, NOT NULL | |
| leave_type_id | BIGINT | FK → hr_leave_types, NOT NULL | |
| from_date | DATE | NOT NULL | |
| to_date | DATE | NOT NULL | |
| days | INTEGER | NOT NULL | |
| reason | TEXT | | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('pending','approved','rejected','cancelled')) DEFAULT 'pending' | |
| approved_by | BIGINT | FK → core_users | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### hr_attendance
Daily attendance log.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| employee_id | BIGINT | FK → hr_employees, NOT NULL | |
| attendance_date | DATE | NOT NULL | |
| check_in | TIMESTAMPTZ | | |
| check_out | TIMESTAMPTZ | | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('present','absent','half_day','on_leave','holiday')) | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

**Unique:** `(employee_id, attendance_date)`

---

## 15. Module 12 — Document Management

Metadata registry with versioning, retention policies, and cross-module linking.

**Prefix: `doc_`**

### doc_documents
Document metadata registry. Files stored externally.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| document_code | VARCHAR(50) | UNIQUE NOT NULL | |
| title | VARCHAR(500) | NOT NULL | |
| document_type | VARCHAR(30) | NOT NULL CHECK (document_type IN ('agreement','kyc','correspondence','report','contract_note','regulatory_filing')) | |
| storage_path | VARCHAR(1000) | NOT NULL | Pointer to external storage |
| file_name | VARCHAR(300) | NOT NULL | |
| file_size | BIGINT | | Bytes |
| mime_type | VARCHAR(100) | | |
| uploaded_by | BIGINT | FK → core_users, NOT NULL | |
| uploaded_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### doc_document_versions
Version history per document. Old versions never overwritten.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| document_id | BIGINT | FK → doc_documents, NOT NULL | |
| version_number | INTEGER | NOT NULL | |
| storage_path | VARCHAR(1000) | NOT NULL | |
| file_size | BIGINT | | |
| change_description | TEXT | | |
| created_by | BIGINT | FK → core_users, NOT NULL | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

**Unique:** `(document_id, version_number)`

### doc_document_links
Polymorphic links to entities across all modules.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| document_id | BIGINT | FK → doc_documents, NOT NULL | |
| linked_entity_type | VARCHAR(50) | NOT NULL | e.g., "client", "fund", "kyc_profile", "case", "submission", "agreement" |
| linked_entity_id | BIGINT | NOT NULL | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

**Unique:** `(document_id, linked_entity_type, linked_entity_id)`

### doc_retention_policies
Retention rules by document type. Default 7 years per Rule 14(3).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| document_type | VARCHAR(30) | UNIQUE NOT NULL | Maps to doc_documents.document_type |
| retention_years | INTEGER | NOT NULL DEFAULT 7 | |
| action_on_expiry | VARCHAR(20) | NOT NULL CHECK (action_on_expiry IN ('archive','delete','review')) DEFAULT 'review' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

### doc_retention_tracker
Per-document retention status. Scheduled job checks expiry.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| id | BIGSERIAL | PK | |
| document_id | BIGINT | FK → doc_documents, UNIQUE NOT NULL | One tracker per document |
| retention_policy_id | BIGINT | FK → doc_retention_policies, NOT NULL | |
| retention_start_date | DATE | NOT NULL | |
| retention_end_date | DATE | NOT NULL | |
| status | VARCHAR(20) | NOT NULL CHECK (status IN ('active','due_for_review','archived','destroyed')) DEFAULT 'active' | |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

---

## 16. Cross-Module Relationships Summary

Key foreign key relationships that link modules together:

| From | To | Via |
|---|---|---|
| stl_settlement_instructions | cst_custody_accounts | custody_account_id |
| stl_settlement_instructions | cst_assets | asset_id |
| ca_entitlements | cst_custody_accounts | custody_account_id |
| ca_income_distributions | gl_journal_entries | journal_entry_id |
| fund_funds | cst_clients | Fund gets a cst_client record with type='fund' |
| fund_expenses | gl_journal_entries | journal_entry_id |
| bil_invoices | cst_clients | client_id |
| bil_accruals | gl_journal_entries | journal_entry_id |
| rec_match_results | cst_holdings / stl_settlement_instructions | internal_entity_type + internal_entity_id |
| reg_report_runs | cst_clients | client_id |
| aml_kyc_profiles | cst_clients | client_id |
| aml_kyc_documents | doc_documents | document_id |
| portal_users | cst_clients | client_id |
| hr_employees | core_users | user_id |
| hr_employees | gl_cost_centres | department_id |
| doc_document_links | any entity | linked_entity_type + linked_entity_id |
| core_approval_requests | any entity | entity_type + entity_id |

---

## 17. Key Indexes

Beyond primary keys and unique constraints, recommended indexes for query performance:

| Table | Index | Purpose |
|---|---|---|
| core_audit_log | (table_name, record_id) | Look up audit history for a specific record |
| core_audit_log | (performed_at) | Time-range audit queries |
| cst_holdings | (custody_account_id, asset_id) | Position lookups (also UNIQUE) |
| cst_holding_movements | (custody_account_id, asset_id, movement_date) | Movement history queries |
| stl_settlement_instructions | (settlement_date, status) | Settlement pipeline dashboard |
| stl_contract_notes | (broker_id, status) | Unmatched contract note queries |
| ca_events | (asset_id, record_date) | Entitlement calculation lookups |
| fund_nav_calculations | (fund_id, nav_date) | NAV lookups (also UNIQUE) |
| gl_journal_lines | (account_id) | Account balance calculations |
| gl_journal_entries | (entry_date, status) | Period-based posting queries |
| rec_breaks | (status, recon_run_id) | Open breaks dashboard |
| reg_filing_calendar | (due_date, status) | Upcoming/overdue filings |
| aml_transaction_alerts | (client_id, status) | Client alert history |
| aml_cases | (status, assigned_to) | Open case workload |
| hr_attendance | (employee_id, attendance_date) | Attendance lookups (also UNIQUE) |

---

## 18. Database Constraints & Triggers

### Constraints

| Rule | Implementation |
|---|---|
| Holdings balance check | CHECK on cst_holdings: `total_quantity = free_quantity + pledged_quantity + blocked_quantity + lien_quantity` |
| GL line validity | CHECK on gl_journal_lines: `debit_amount >= 0 AND credit_amount >= 0 AND (debit_amount = 0 OR credit_amount = 0)` |
| Leave balance consistency | CHECK on hr_leave_balances: `remaining_days = entitled_days - used_days` |
| Audit log immutability | REVOKE UPDATE, DELETE on core_audit_log for all application roles |
| Holding movements immutability | REVOKE UPDATE, DELETE on cst_holding_movements for all application roles |

### Triggers

| Trigger | Table | Purpose |
|---|---|---|
| Audit log auto-insert | All critical tables | Before INSERT/UPDATE/DELETE, write old_data and new_data to core_audit_log |
| GL balance check | gl_journal_entries | Before status change to 'posted', verify SUM(debits) = SUM(credits) across journal lines |
| Holdings update | cst_holding_movements | After INSERT, update corresponding cst_holdings quantities |
| Leave balance update | hr_leave_requests | After status change to 'approved', decrement hr_leave_balances |

---

## 19. Table Count Summary

| Module | Prefix | Tables |
|---|---|---|
| Core / Cross-cutting | core_ | 7 |
| 01 — Custody & Safekeeping | cst_ | 9 |
| 02 — Settlement & Clearing | stl_ | 7 |
| 03 — Corporate Actions | ca_ | 7 |
| 04 — Fund Custody | fund_ | 13 |
| 05 — General Ledger | gl_ | 7 |
| 06 — Billing & Fees | bil_ | 7 |
| 07 — Reconciliation | rec_ | 7 |
| 08 — Regulatory Reporting | reg_ | 5 |
| 09 — AML/KYC | aml_ | 10 |
| 10 — Client Portal | portal_ | 6 |
| 11 — HR & Payroll | hr_ | 10 |
| 12 — Document Management | doc_ | 5 |
| **Total** | | **100** |

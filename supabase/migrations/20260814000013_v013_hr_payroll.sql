-- V013: HR & Payroll (Module 11)
-- Prefix: hr_
-- Dependencies: V001 (core_users), V003 (gl_cost_centres)

BEGIN;

-- ============================================================
-- hr_employees: Staff master
-- ============================================================
CREATE TABLE hr_employees (
    id                  BIGSERIAL       PRIMARY KEY,
    user_id             BIGINT          UNIQUE REFERENCES core_users(id),
    employee_code       VARCHAR(20)     UNIQUE NOT NULL,
    full_name           VARCHAR(300)    NOT NULL,
    designation         VARCHAR(100),
    department_id       BIGINT          REFERENCES gl_cost_centres(id) ON DELETE RESTRICT,
    date_of_joining     DATE            NOT NULL,
    date_of_leaving     DATE,
    employment_status   VARCHAR(20)     NOT NULL DEFAULT 'active'
                                        CHECK (employment_status IN ('active', 'on_leave', 'terminated')),
    reporting_to        BIGINT          REFERENCES hr_employees(id) ON DELETE RESTRICT,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- hr_salary_structures: Salary component definitions
-- ============================================================
CREATE TABLE hr_salary_structures (
    id              BIGSERIAL       PRIMARY KEY,
    structure_name  VARCHAR(200)    NOT NULL,
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- hr_salary_components: Components within a structure
-- ============================================================
CREATE TABLE hr_salary_components (
    id                  BIGSERIAL       PRIMARY KEY,
    salary_structure_id BIGINT          NOT NULL REFERENCES hr_salary_structures(id) ON DELETE RESTRICT,
    component_name      VARCHAR(50)     NOT NULL,
    component_type      VARCHAR(20)     NOT NULL
                                        CHECK (component_type IN ('earning', 'deduction')),
    calculation_method  VARCHAR(30)     NOT NULL
                                        CHECK (calculation_method IN ('fixed', 'percentage_of_basic')),
    default_amount      NUMERIC(18,4),
    default_percentage  NUMERIC(8,4),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- hr_employee_salaries: Employee's assigned salary structure
-- ============================================================
CREATE TABLE hr_employee_salaries (
    id                  BIGSERIAL       PRIMARY KEY,
    employee_id         BIGINT          NOT NULL REFERENCES hr_employees(id) ON DELETE RESTRICT,
    salary_structure_id BIGINT          NOT NULL REFERENCES hr_salary_structures(id) ON DELETE RESTRICT,
    basic_salary        NUMERIC(18,4)   NOT NULL,
    effective_from      DATE            NOT NULL,
    effective_to        DATE,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- hr_payroll_runs: Monthly payroll execution
-- ============================================================
CREATE TABLE hr_payroll_runs (
    id              BIGSERIAL       PRIMARY KEY,
    payroll_month   INTEGER         NOT NULL,
    payroll_year    INTEGER         NOT NULL,
    status          VARCHAR(20)     NOT NULL DEFAULT 'draft'
                                    CHECK (status IN ('draft', 'calculated', 'approved', 'paid')),
    calculated_by   BIGINT          REFERENCES core_users(id),
    approved_by     BIGINT          REFERENCES core_users(id),
    total_gross     NUMERIC(18,4),
    total_deductions NUMERIC(18,4),
    total_net       NUMERIC(18,4),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (payroll_month, payroll_year)
);

-- ============================================================
-- hr_payroll_lines: Per-employee payroll breakdown
-- ============================================================
CREATE TABLE hr_payroll_lines (
    id              BIGSERIAL       PRIMARY KEY,
    payroll_run_id  BIGINT          NOT NULL REFERENCES hr_payroll_runs(id) ON DELETE RESTRICT,
    employee_id     BIGINT          NOT NULL REFERENCES hr_employees(id) ON DELETE RESTRICT,
    component_id    BIGINT          NOT NULL REFERENCES hr_salary_components(id) ON DELETE RESTRICT,
    amount          NUMERIC(18,4)   NOT NULL,
    is_deduction    BOOLEAN         NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- hr_leave_types: Leave type definitions
-- ============================================================
CREATE TABLE hr_leave_types (
    id                  BIGSERIAL       PRIMARY KEY,
    leave_name          VARCHAR(50)     UNIQUE NOT NULL,
    max_days_per_year   INTEGER         NOT NULL,
    is_paid             BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- hr_leave_balances: Current leave balance per employee per year
-- ============================================================
CREATE TABLE hr_leave_balances (
    id              BIGSERIAL       PRIMARY KEY,
    employee_id     BIGINT          NOT NULL REFERENCES hr_employees(id) ON DELETE RESTRICT,
    leave_type_id   BIGINT          NOT NULL REFERENCES hr_leave_types(id) ON DELETE RESTRICT,
    year            INTEGER         NOT NULL,
    entitled_days   INTEGER         NOT NULL,
    used_days       INTEGER         NOT NULL DEFAULT 0,
    remaining_days  INTEGER         NOT NULL,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (employee_id, leave_type_id, year),
    CONSTRAINT chk_hr_leave_balances CHECK (remaining_days = entitled_days - used_days)
);

-- ============================================================
-- hr_leave_requests: Leave applications
-- ============================================================
CREATE TABLE hr_leave_requests (
    id              BIGSERIAL       PRIMARY KEY,
    employee_id     BIGINT          NOT NULL REFERENCES hr_employees(id) ON DELETE RESTRICT,
    leave_type_id   BIGINT          NOT NULL REFERENCES hr_leave_types(id) ON DELETE RESTRICT,
    from_date       DATE            NOT NULL,
    to_date         DATE            NOT NULL,
    days            INTEGER         NOT NULL,
    reason          TEXT,
    status          VARCHAR(20)     NOT NULL DEFAULT 'pending'
                                    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
    approved_by     BIGINT          REFERENCES core_users(id),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- hr_attendance: Daily attendance log
-- ============================================================
CREATE TABLE hr_attendance (
    id              BIGSERIAL       PRIMARY KEY,
    employee_id     BIGINT          NOT NULL REFERENCES hr_employees(id) ON DELETE RESTRICT,
    attendance_date DATE            NOT NULL,
    check_in        TIMESTAMPTZ,
    check_out       TIMESTAMPTZ,
    status          VARCHAR(20)     NOT NULL
                                    CHECK (status IN ('present', 'absent', 'half_day', 'on_leave', 'holiday')),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (employee_id, attendance_date)
);

COMMIT;

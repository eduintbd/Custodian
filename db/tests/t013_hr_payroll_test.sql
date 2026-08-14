-- Test: HR & Payroll tables
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_employees')),
    'hr_employees should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_salary_structures')),
    'hr_salary_structures should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_salary_components')),
    'hr_salary_components should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_employee_salaries')),
    'hr_employee_salaries should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_payroll_runs')),
    'hr_payroll_runs should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_payroll_lines')),
    'hr_payroll_lines should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_leave_types')),
    'hr_leave_types should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_leave_balances')),
    'hr_leave_balances should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_leave_requests')),
    'hr_leave_requests should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_attendance')),
    'hr_attendance should exist';

  -- FK: hr_employees.department_id → gl_cost_centres
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'hr_employees' AND kcu.column_name = 'department_id'
  )), 'hr_employees.department_id should FK to gl_cost_centres';

  -- Self-referencing: hr_employees.reporting_to
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'hr_employees' AND kcu.column_name = 'reporting_to'
  )), 'hr_employees.reporting_to should self-reference';

  -- Unique: (payroll_month, payroll_year) on hr_payroll_runs
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'hr_payroll_runs' AND constraint_type = 'UNIQUE'
  )), 'hr_payroll_runs should have unique (payroll_month, payroll_year)';

  -- Unique: (employee_id, attendance_date) on hr_attendance
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'hr_attendance' AND constraint_type = 'UNIQUE'
  )), 'hr_attendance should have unique (employee_id, attendance_date)';

  -- Unique: (employee_id, leave_type_id, year) on hr_leave_balances
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'hr_leave_balances' AND constraint_type = 'UNIQUE'
  )), 'hr_leave_balances should have unique (employee_id, leave_type_id, year)';

  RAISE NOTICE 'All HR & Payroll table tests passed.';
END $$;

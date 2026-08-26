/**
 * Returns the first row, throwing if there is none.
 *
 * The codebase compiles with noUncheckedIndexedAccess, so `result.rows[0]` is
 * `T | undefined` everywhere. For queries that must return a row — a RETURNING
 * clause, a lookup by primary key — this makes the expectation explicit and
 * fails with a useful message rather than "cannot read property of undefined".
 */
export function firstRow<T>(result: { rows: T[] }, whatWasExpected: string): T {
  const row = result.rows[0]
  if (row === undefined) {
    throw new Error(`expected ${whatWasExpected} but the query returned no rows`)
  }
  return row
}

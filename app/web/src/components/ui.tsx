import { isValidElement, type ReactNode } from "react";
import type { Column, PillTone, Row, StatSpec, TableSpec } from "../types";

export function Pill({ tone, children }: { tone: PillTone; children: ReactNode }) {
  return <span className={`pill ${tone}`}>{children}</span>;
}

export function RuleChip({ children }: { children: ReactNode }) {
  return <span className="rulechip">{children}</span>;
}

export function StatTile({ spec }: { spec: StatSpec }) {
  const cls = spec.tone === "gold" ? "stat gold" : spec.tone === "info" ? "stat info" : "stat";
  return (
    <div className={cls}>
      <div className="k">
        {spec.key}
        {spec.rule ? <span className="rulechip" style={{ padding: "2px 7px", fontSize: 10 }}>{spec.rule}</span> : null}
      </div>
      <div className="v">{spec.value}</div>
      <div className="d">
        {spec.trend ? <span className={`trend ${spec.trend.dir}`}>{spec.trend.dir === "up" ? "▲" : "▼"} {spec.trend.label}</span> : null}
        {spec.trend && spec.hint ? " · " : null}
        {spec.hint}
      </div>
    </div>
  );
}

export function StatGrid({ stats }: { stats: StatSpec[] }) {
  return (
    <div className="statgrid">
      {stats.map((s) => (
        <StatTile key={s.key} spec={s} />
      ))}
    </div>
  );
}

function cellClass(col: Column): string {
  if (col.kind === "num") return "num";
  if (col.kind === "mono") return "mono";
  return "";
}

function renderCell(col: Column, row: Row) {
  const raw = row[col.key];

  // Live pages pass elements (pills, action buttons) as cell values; static
  // demo data passes strings and numbers. Elements render as-is.
  if (isValidElement(raw)) return raw;
  if (raw === null || raw === undefined) return "—";

  if (col.kind === "pill") {
    const tone = (col.tone?.[String(raw)] ?? "neutral") as PillTone;
    return <Pill tone={tone}>{String(raw)}</Pill>;
  }
  if (col.kind === "num") {
    const n = typeof raw === "number" ? raw : Number(raw);
    return Number.isFinite(n) ? n.toLocaleString("en-US") : String(raw);
  }
  if (col.kind === "primary") return <span className="primary">{String(raw)}</span>;
  return String(raw);
}

export function DataTable({ spec }: { spec: TableSpec }) {
  return (
    <div className="tablewrap">
      <table className="data">
        <thead>
          <tr>
            {spec.columns.map((c) => (
              <th key={c.key} className={c.kind === "num" ? "num" : ""}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {spec.rows.map((row, i) => (
            <tr key={i}>
              {spec.columns.map((c) => (
                <td key={c.key} className={cellClass(c)}>
                  {renderCell(c, row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Card({ title, hint, children, action }: { title?: string; hint?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="card">
      {title ? (
        <div className="card-head">
          <h3>{title}</h3>
          {action ?? (hint ? <span className="hint">{hint}</span> : null)}
        </div>
      ) : null}
      {children}
    </div>
  );
}

export function PageHeader({ eyebrow, title, subtitle, rules, actions }: { eyebrow?: string; title: string; subtitle?: string; rules?: string[]; actions?: ReactNode }) {
  return (
    <div className="pagehead">
      <div>
        {eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}
        <h1>{title}</h1>
        {subtitle ? <p className="sub">{subtitle}</p> : null}
      </div>
      <div className="headchips">
        {rules?.map((r) => <RuleChip key={r}>{r}</RuleChip>)}
        {actions}
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { api, errorMessage } from "../lib/api";
import { Banner } from "../components/Banner";
import { Card, DataTable, PageHeader, Pill } from "../components/ui";
import { useAuth } from "../auth/AuthContext";
import { bdt } from "../lib/format";

interface NavOption {
  id: number;
  nav_date: string;
  fund_name: string;
  fund_code: string;
  trustee_name: string;
  status: string;
}

interface Report {
  id: number;
  template_name: string;
  regulator: string;
  fund_name: string | null;
  status: string;
  error_count: string;
  submission_reference: string | null;
}

interface CalendarEntry {
  id: number;
  filing_period_label: string;
  due_date: string;
  status: string;
  template_name: string;
  regulator: string;
  output_format: string;
  days_remaining: number;
}

const REGULATOR_LABEL: Record<string, string> = {
  bsec: "BSEC",
  bangladesh_bank: "Bangladesh Bank",
  trustee: "Trustee",
  internal: "Internal",
};

interface Payload {
  fundName: string;
  fundCode: string;
  amcName: string;
  trusteeName: string;
  custodianName: string;
  navDate: string;
  totalAssets: number;
  totalLiabilities: number;
  netAssets: number;
  unitsOutstanding: number;
  navPerUnit: number;
  unitHolderCount: number;
  dematUnits: number;
  certificateUnits: number;
  holdings: { ticker: string; assetName: string; quantity: number; closePrice: number; marketValue: number }[];
  validationErrors?: { severity: string; message: string }[];
}

export default function Compliance() {
  const { has } = useAuth();
  const [navs, setNavs] = useState<NavOption[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [calendar, setCalendar] = useState<CalendarEntry[]>([]);
  const [preview, setPreview] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const canGenerate = has("compliance_officer", "custodian_manager");
  const canSubmit = has("compliance_officer");

  async function reload() {
    const [n, r, c] = await Promise.all([
      api.get<{ runs: NavOption[] }>("/nav"),
      api.get<{ reports: Report[] }>("/reports"),
      api.get<{ calendar: CalendarEntry[] }>("/reports/calendar"),
    ]);
    const published = n.runs.filter((x) => x.status === "published");
    setNavs(published);
    setSelected((prev) => prev ?? published[0]?.id ?? null);
    setReports(r.reports);
    setCalendar(c.calendar);
  }

  useEffect(() => {
    reload().catch((e) => setError(errorMessage(e)));
  }, []);

  async function generate(destination: "trustee" | "bsec") {
    if (selected === null) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const r = await api.post<{ payload: Payload }>("/reports/generate", {
        navCalculationId: selected,
        destination,
      });
      setPreview(r.payload);
      await reload();
      setNotice(
        destination === "trustee"
          ? `Trustee report generated for ${r.payload.trusteeName}.`
          : "BSEC Rule 15 monthly filing generated.",
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function submit(id: number, to: string) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const r = await api.post<{ submissionReference: string }>(`/reports/${id}/submit`, {
        submittedTo: to === "trustee" ? "trustee" : "bsec",
      });
      await reload();
      setNotice(`Submitted. Reference ${r.submissionReference}.`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Regulatory & Trustee Reporting"
        title="Filing calendar, generation and submission"
        subtitle="Reports are generated only from a published NAV and are locked to it, so a filing can never drift from the number it certifies."
        rules={["SEC Custodial Rules 2003 · Rule 15", "BSEC Mutual Fund Rules 2025"]}
      />

      {error && <Banner tone="bad" onDismiss={() => setError(null)}>{error}</Banner>}
      {notice && <Banner tone="good" onDismiss={() => setNotice(null)}>{notice}</Banner>}

      <Card title="Statutory filing calendar" hint="Deadlines and the filings that satisfy them, on one page">
        <DataTable
          spec={{
            id: "calendar",
            label: "Calendar",
            columns: [
              { key: "template_name", label: "Return", kind: "primary" },
              { key: "reg", label: "Filed to" },
              { key: "filing_period_label", label: "Period" },
              { key: "due_date", label: "Due", kind: "mono" },
              { key: "remaining", label: "Days left", kind: "mono" },
              { key: "state", label: "Status" },
            ],
            rows: calendar.map((c) => ({
              template_name: c.template_name,
              reg: REGULATOR_LABEL[c.regulator] ?? c.regulator,
              filing_period_label: c.filing_period_label,
              due_date: String(c.due_date).slice(0, 10),
              remaining:
                c.status === "submitted"
                  ? "—"
                  : Number(c.days_remaining) < 0
                    ? `${Math.abs(Number(c.days_remaining))} overdue`
                    : String(c.days_remaining),
              state: (
                <Pill
                  tone={
                    c.status === "submitted"
                      ? "good"
                      : c.status === "overdue"
                        ? "bad"
                        : c.status === "in_progress"
                          ? "info"
                          : "neutral"
                  }
                >
                  {c.status.replace("_", " ")}
                </Pill>
              ),
            })),
          }}
        />
      </Card>

      <Card title="Generate a filing">
        {navs.length === 0 ? (
          <p className="hint">
            No published NAV yet. Publish one on the Fund Accounting page first — a draft cannot
            be reported.
          </p>
        ) : (
          <div className="toolbar">
            <select
              className="input"
              value={selected ?? ""}
              onChange={(e) => setSelected(Number(e.target.value))}
              aria-label="Published NAV"
            >
              {navs.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.fund_name} — {n.nav_date.slice(0, 10)} ({n.trustee_name})
                </option>
              ))}
            </select>
            <button className="btn" onClick={() => generate("trustee")} disabled={busy || !canGenerate}>
              Generate trustee report
            </button>
            <button className="btn btn-ghost" onClick={() => generate("bsec")} disabled={busy || !canGenerate}>
              Generate BSEC Rule 15 filing
            </button>
          </div>
        )}
        {!canGenerate && <p className="hint">Your role cannot generate filings.</p>}
      </Card>

      {preview && (
        <Card
          title={`${preview.fundName} — NAV as at ${preview.navDate}`}
          hint={`Custodian: ${preview.custodianName}`}
        >
          <p className="hint">
            Asset manager <strong>{preview.amcName}</strong> · Trustee{" "}
            <strong>{preview.trusteeName}</strong>
          </p>

          {preview.validationErrors && preview.validationErrors.length > 0 && (
            <div style={{ padding: "0 20px" }}>
              <Banner tone="bad">
                {preview.validationErrors.length} validation error(s):{" "}
                {preview.validationErrors.map((v) => v.message).join("; ")}
              </Banner>
            </div>
          )}

          <DataTable
            spec={{
              id: "summary",
              label: "Summary",
              columns: [
                { key: "k", label: "Item", kind: "primary" },
                { key: "v", label: "Value", kind: "num" },
              ],
              rows: [
                { k: "Total assets", v: bdt(preview.totalAssets) },
                { k: "Total liabilities", v: bdt(preview.totalLiabilities) },
                { k: "Net assets", v: bdt(preview.netAssets) },
                { k: "Units outstanding", v: preview.unitsOutstanding.toLocaleString() },
                { k: "NAV per unit", v: preview.navPerUnit.toFixed(4) },
                { k: "Units — dematerialised (BO)", v: preview.dematUnits.toLocaleString() },
                { k: "Units — e-certificate (non-BO)", v: preview.certificateUnits.toLocaleString() },
                { k: "Unit holders", v: preview.unitHolderCount.toLocaleString() },
              ],
            }}
          />

          <DataTable
            spec={{
              id: "sched",
              label: "Schedule of investments",
              columns: [
                { key: "ticker", label: "Ticker", kind: "mono" },
                { key: "assetName", label: "Security", kind: "primary" },
                { key: "quantity", label: "Quantity", kind: "num" },
                { key: "closePrice", label: "Close", kind: "num" },
                { key: "marketValue", label: "Market value", kind: "num" },
              ],
              rows: preview.holdings.map((h) => ({
                ticker: h.ticker,
                assetName: h.assetName,
                quantity: h.quantity,
                closePrice: h.closePrice,
                marketValue: h.marketValue,
              })),
            }}
          />
        </Card>
      )}

      <Card title="Report runs" hint="Validation runs at generation, not at submission">
        <DataTable
          spec={{
            id: "reports",
            label: "Reports",
            columns: [
              { key: "template_name", label: "Report", kind: "primary" },
              { key: "regulator", label: "Destination" },
              { key: "fund_name", label: "Fund" },
              { key: "errors", label: "Validation" },
              { key: "state", label: "Status" },
              { key: "submission_reference", label: "Reference", kind: "mono" },
              { key: "action", label: "" },
            ],
            rows: reports.map((r) => ({
              template_name: r.template_name,
              regulator: r.regulator.toUpperCase(),
              fund_name: r.fund_name ?? "—",
              errors:
                Number(r.error_count) > 0 ? (
                  <Pill tone="bad">{r.error_count} error(s)</Pill>
                ) : (
                  <Pill tone="good">clean</Pill>
                ),
              state: (
                <Pill tone={r.status === "submitted" ? "good" : r.status === "validated" ? "info" : "warn"}>
                  {r.status}
                </Pill>
              ),
              submission_reference: r.submission_reference ?? "—",
              action:
                canSubmit && r.status !== "submitted" ? (
                  <button
                    className="btn btn-sm"
                    onClick={() => submit(r.id, r.regulator)}
                    disabled={busy}
                  >
                    Submit
                  </button>
                ) : (
                  ""
                ),
            })),
          }}
        />
      </Card>
    </>
  );
}

import { useEffect, useState } from "react";
import { api, errorMessage } from "../lib/api";
import { FundPicker } from "../components/FundPicker";
import { Card, DataTable, PageHeader, Pill } from "../components/ui";
import { useAuth } from "../auth/AuthContext";
import { Banner } from "../components/Banner";

interface Submission {
  id: number;
  file_name: string;
  status: string;
  fund_name: string;
  amc_name: string;
  line_count: string;
  verified_count: string;
}

interface Line {
  id: number;
  ticker: string;
  asset_name: string;
  quantity: string;
  average_cost: string | null;
  status: string;
}

interface Holding {
  fund_code: string;
  amc_name: string;
  ticker: string;
  asset_name: string;
  isin: string | null;
  total_quantity: string;
  average_cost: string | null;
  market_value: string | null;
}

const SAMPLE_LINES = [
  { ticker: "GP", quantity: 120000, averageCost: 318.4 },
  { ticker: "SQURPHARMA", quantity: 80000, averageCost: 205.1 },
  { ticker: "BRACBANK", quantity: 250000, averageCost: 54.9 },
];

export default function AssetRegistry() {
  const { has } = useAuth();
  const [fundId, setFundId] = useState<number | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isCustodian = has("custodian_ops", "custodian_manager");
  const isAmc = has("asset_manager");

  async function reload() {
    const [s, h] = await Promise.all([
      api.get<{ submissions: Submission[] }>("/assets/submissions"),
      api.get<{ holdings: Holding[] }>("/assets/holdings"),
    ]);
    setSubmissions(s.submissions);
    setHoldings(h.holdings);
  }

  useEffect(() => {
    reload().catch((e) => setError(errorMessage(e)));
  }, []);

  async function openSubmission(id: number) {
    setOpenId(id);
    try {
      const r = await api.get<{ lines: Line[] }>(`/assets/submissions/${id}/lines`);
      setLines(r.lines);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function verify(lineId: number) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await api.post(`/assets/lines/${lineId}/verify`);
      if (openId !== null) await openSubmission(openId);
      await reload();
      setNotice("Line verified. Posted to the position ledger.");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function submitStatement() {
    if (fundId === null) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      await api.post("/assets/submissions", {
        fundId,
        fileName: `holdings-statement-${today}.pdf`,
        lines: SAMPLE_LINES,
      });
      await reload();
      setNotice("Statement submitted. Awaiting custodian verification.");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Asset Registry"
        title="Securities holdings under custody"
        subtitle="The asset manager submits a holdings statement; nothing enters the registry until the custodian verifies it line by line."
        rules={["Rule 12 · Segregation", "Rule 14 · Records"]}
      />

      {error && <Banner tone="bad" onDismiss={() => setError(null)}>{error}</Banner>}
      {notice && <Banner tone="good" onDismiss={() => setNotice(null)}>{notice}</Banner>}

      {isAmc && (
        <Card title="Submit a holdings statement">
          <p className="hint">
            Submitted as the asset manager. You cannot verify your own submission.
          </p>
          <div className="toolbar">
            <FundPicker value={fundId} onChange={setFundId} />
            <button className="btn" onClick={submitStatement} disabled={busy || fundId === null}>
              Submit statement
            </button>
          </div>
        </Card>
      )}

      <Card title="Intake queue" hint={`${submissions.length} statement(s)`}>
        <DataTable
          spec={{
            id: "submissions",
            label: "Submissions",
            columns: [
              { key: "amc_name", label: "Asset manager", kind: "primary" },
              { key: "fund_name", label: "Fund" },
              { key: "file_name", label: "Statement", kind: "mono" },
              { key: "progress", label: "Verified" },
              { key: "state", label: "Status" },
              { key: "action", label: "" },
            ],
            rows: submissions.map((s) => ({
              amc_name: s.amc_name,
              fund_name: s.fund_name,
              file_name: s.file_name,
              progress: `${s.verified_count} / ${s.line_count}`,
              state: (
                <Pill tone={s.status === "verified" ? "good" : s.status === "part_verified" ? "info" : "warn"}>
                  {s.status.replace("_", " ")}
                </Pill>
              ),
              action: (
                <button className="btn btn-sm btn-ghost" onClick={() => openSubmission(s.id)}>
                  {openId === s.id ? "Viewing" : "Open"}
                </button>
              ),
            })),
          }}
        />
      </Card>

      {openId !== null && (
        <Card title="Statement lines" hint="Verification posts to the immutable position ledger">
          <DataTable
            spec={{
              id: "lines",
              label: "Lines",
              columns: [
                { key: "ticker", label: "Ticker", kind: "mono" },
                { key: "asset_name", label: "Security", kind: "primary" },
                { key: "quantity", label: "Quantity", kind: "num" },
                { key: "average_cost", label: "Avg cost", kind: "num" },
                { key: "state", label: "Status" },
                { key: "action", label: "" },
              ],
              rows: lines.map((l) => ({
                ticker: l.ticker,
                asset_name: l.asset_name,
                quantity: Number(l.quantity),
                average_cost: l.average_cost === null ? "—" : Number(l.average_cost),
                state: (
                  <Pill tone={l.status === "verified" ? "good" : "warn"}>{l.status}</Pill>
                ),
                action:
                  isCustodian && l.status === "pending" ? (
                    <button className="btn btn-sm" onClick={() => verify(l.id)} disabled={busy}>
                      Verify
                    </button>
                  ) : (
                    ""
                  ),
              })),
            }}
          />
        </Card>
      )}

      <Card title="Registry" hint="Positions derived from verified movements">
        <DataTable
          spec={{
            id: "holdings",
            label: "Holdings",
            columns: [
              { key: "amc_name", label: "Asset manager" },
              { key: "fund_code", label: "Fund", kind: "mono" },
              { key: "asset_name", label: "Security", kind: "primary" },
              { key: "isin", label: "ISIN", kind: "mono" },
              { key: "total_quantity", label: "Quantity", kind: "num" },
              { key: "average_cost", label: "Avg cost", kind: "num" },
              { key: "market_value", label: "Market value", kind: "num" },
            ],
            rows: holdings.map((h) => ({
              amc_name: h.amc_name,
              fund_code: h.fund_code,
              asset_name: h.asset_name,
              isin: h.isin ?? "—",
              total_quantity: Number(h.total_quantity),
              average_cost: h.average_cost === null ? "—" : Number(h.average_cost),
              market_value: h.market_value === null ? "not yet valued" : Number(h.market_value),
            })),
          }}
        />
      </Card>
    </>
  );
}

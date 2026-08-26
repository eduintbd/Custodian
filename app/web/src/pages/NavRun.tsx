import { useEffect, useState } from "react";
import { api, ApiError, errorMessage } from "../lib/api";
import { FundPicker } from "../components/FundPicker";
import { Banner } from "../components/Banner";
import { Card, DataTable, PageHeader, Pill, StatGrid } from "../components/ui";
import { useAuth } from "../auth/AuthContext";
import { bdt } from "../lib/format";

interface Run {
  id: number;
  nav_date: string;
  total_assets: string;
  total_liabilities: string;
  net_assets: string;
  units_outstanding: string;
  nav_per_unit: string;
  status: string;
  fund_name: string;
  fund_code: string;
  amc_name: string;
  trustee_name: string;
  calculated_by_name: string | null;
  approved_by_name: string | null;
}

interface Line {
  line_type: string;
  description: string;
  amount: string;
}

const LIABILITIES = [
  { lineType: "management_fee", description: "Management fee accrual", amount: 250000 },
  { lineType: "expense_provision", description: "Custodian and trustee fees", amount: 75000 },
];

export default function NavRun() {
  const { has } = useAuth();
  const [fundId, setFundId] = useState<number | null>(null);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [runs, setRuns] = useState<Run[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [unpriced, setUnpriced] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const isOps = has("custodian_ops", "custodian_manager");
  const isManager = has("custodian_manager");

  async function reload() {
    setRuns((await api.get<{ runs: Run[] }>("/nav")).runs);
  }

  useEffect(() => {
    reload().catch((e) => setError(errorMessage(e)));
  }, []);

  function clearMessages() {
    setError(null);
    setNotice(null);
    setUnpriced([]);
  }

  async function capturePrices() {
    clearMessages();
    setBusy(true);
    try {
      const r = await api.post<{ captured: number; unpriced: string[]; source: string }>(
        "/prices/capture",
        { valuationDate: date },
      );
      setUnpriced(r.unpriced);
      setNotice(`Captured ${r.captured} closing price(s) for ${date} from source "${r.source}".`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function runNav() {
    if (fundId === null) return;
    clearMessages();
    setBusy(true);
    try {
      await api.post("/nav/run", { fundId, valuationDate: date, liabilities: LIABILITIES });
      await reload();
      setNotice(`Valuation drafted for ${date}. A second user must approve it.`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        const detail = e.detail as { unpricedTickers?: string[] } | undefined;
        setUnpriced(detail?.unpricedTickers ?? []);
        setError(
          "NAV refused: assets are held with no price for this date. Capture prices first.",
        );
      } else {
        setError(errorMessage(e));
      }
    } finally {
      setBusy(false);
    }
  }

  async function act(id: number, action: "approve" | "publish") {
    clearMessages();
    setBusy(true);
    try {
      await api.post(`/nav/${id}/${action}`);
      await reload();
      setNotice(
        action === "approve"
          ? "NAV approved by the checker."
          : "NAV published. It is now immutable and reportable.",
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function openRun(id: number) {
    setOpenId(id);
    try {
      setLines((await api.get<{ lines: Line[] }>(`/nav/${id}/lines`)).lines);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const latest = runs[0];

  return (
    <>
      <PageHeader
        eyebrow="Fund Accounting"
        title="NAV calculation"
        subtitle="Net asset value computed from verified holdings and captured closing prices. Drafted by one user, approved by another, immutable once published."
        rules={["BSEC Mutual Fund Rules 2025"]}
      />

      {latest && (
        <StatGrid
          stats={[
            { key: "Net assets", value: bdt(Number(latest.net_assets)), tone: "accent" },
            { key: "Units outstanding", value: Number(latest.units_outstanding).toLocaleString() },
            {
              key: "NAV per unit",
              value: Number(latest.nav_per_unit).toFixed(4),
              tone: "gold",
              hint: `${latest.fund_code} · ${latest.nav_date.slice(0, 10)}`,
            },
            { key: "Status", value: latest.status, hint: latest.approved_by_name ? `approved by ${latest.approved_by_name}` : "awaiting approval" },
          ]}
        />
      )}

      {error && <Banner tone="bad" onDismiss={() => setError(null)}>{error}</Banner>}
      {unpriced.length > 0 && (
        <Banner tone="warn" onDismiss={() => setUnpriced([])}>
          No price available for: {unpriced.join(", ")}. These assets cannot be valued.
        </Banner>
      )}
      {notice && <Banner tone="good" onDismiss={() => setNotice(null)}>{notice}</Banner>}

      {isOps && (
        <Card title="Run a valuation">
          <div className="toolbar">
            <FundPicker value={fundId} onChange={setFundId} />
            <input
              className="input"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              aria-label="Valuation date"
            />
            <button className="btn btn-ghost" onClick={capturePrices} disabled={busy}>
              Capture DSE closing prices
            </button>
            <button className="btn" onClick={runNav} disabled={busy || fundId === null}>
              Run valuation
            </button>
          </div>
        </Card>
      )}

      <Card title="Valuation runs" hint="Maker and checker are recorded on every run">
        <DataTable
          spec={{
            id: "runs",
            label: "Runs",
            columns: [
              { key: "amc_name", label: "Asset manager" },
              { key: "fund_code", label: "Fund", kind: "mono" },
              { key: "nav_date", label: "Date", kind: "mono" },
              { key: "net", label: "Net assets", kind: "num" },
              { key: "nav", label: "NAV/unit", kind: "mono" },
              { key: "maker", label: "Calculated by" },
              { key: "checker", label: "Approved by" },
              { key: "state", label: "Status" },
              { key: "action", label: "" },
            ],
            rows: runs.map((r) => ({
              amc_name: r.amc_name,
              fund_code: r.fund_code,
              nav_date: r.nav_date.slice(0, 10),
              net: bdt(Number(r.net_assets)),
              nav: Number(r.nav_per_unit).toFixed(4),
              maker: r.calculated_by_name ?? "—",
              checker: r.approved_by_name ?? "—",
              state: (
                <Pill
                  tone={
                    r.status === "published" ? "good" : r.status === "approved" ? "info" : "warn"
                  }
                >
                  {r.status}
                </Pill>
              ),
              action: (
                <>
                  <button className="btn btn-sm btn-ghost" onClick={() => openRun(r.id)}>
                    Components
                  </button>
                  {isManager && r.status === "draft" && (
                    <button className="btn btn-sm" onClick={() => act(r.id, "approve")} disabled={busy}>
                      Approve
                    </button>
                  )}
                  {isManager && r.status === "approved" && (
                    <button className="btn btn-sm" onClick={() => act(r.id, "publish")} disabled={busy}>
                      Publish
                    </button>
                  )}
                </>
              ),
            })),
          }}
        />
      </Card>

      {openId !== null && (
        <Card
          title="Valuation components"
          hint="Every figure derives from a verified holding and a captured price"
        >
          <DataTable
            spec={{
              id: "lines",
              label: "Components",
              columns: [
                { key: "line_type", label: "Type", kind: "mono" },
                { key: "description", label: "Description", kind: "primary" },
                { key: "amount", label: "Amount", kind: "num" },
              ],
              rows: lines.map((l) => ({
                line_type: l.line_type.replace(/_/g, " "),
                description: l.description,
                amount: Number(l.amount),
              })),
            }}
          />
        </Card>
      )}
    </>
  );
}

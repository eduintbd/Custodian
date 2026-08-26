import { useEffect, useState } from "react";
import { api, errorMessage } from "../lib/api";
import { Banner } from "../components/Banner";
import { Card, DataTable, PageHeader, Pill, StatGrid } from "../components/ui";
import { bdt } from "../lib/format";

interface FundRow {
  id: number;
  fund_code: string;
  fund_name: string;
  fund_type: string;
  status: string;
  amc_name: string;
  trustee_name: string;
  custody_account: string | null;
  cash_balance: string;
  bank_accounts: string;
  securities_value: string;
  units_outstanding: string;
  latest_nav: string | null;
  latest_nav_date: string | null;
}

interface Account {
  id: number;
  bank_name: string;
  account_number: string;
  account_type: string;
  status: string;
  balance: string;
}

interface Movement {
  transaction_date: string;
  transaction_type: string;
  amount: string;
  counterparty: string | null;
  reference: string | null;
  status: string;
  account_number: string;
  account_type: string;
}

const FLOW_LABEL: Record<string, string> = {
  subscription_inflow: "Subscription in",
  redemption_outflow: "Redemption out",
  trade_settlement: "Trade settlement",
  dividend_received: "Dividend received",
  expense_payment: "Expense payment",
  fee_deduction: "Fee deduction",
};

export default function FundCustody() {
  const [funds, setFunds] = useState<FundRow[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ funds: FundRow[] }>("/fund-custody")
      .then((r) => setFunds(r.funds))
      .catch((e) => setError(errorMessage(e)));
  }, []);

  async function openCash(fundId: number) {
    if (openId === fundId) {
      setOpenId(null);
      return;
    }
    setOpenId(fundId);
    try {
      const r = await api.get<{ accounts: Account[]; movements: Movement[] }>(
        `/fund-custody/${fundId}/cash`,
      );
      setAccounts(r.accounts);
      setMovements(r.movements);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const totalCash = funds.reduce((s, f) => s + Number(f.cash_balance), 0);
  const totalSecurities = funds.reduce((s, f) => s + Number(f.securities_value), 0);
  const navPublished = funds.filter((f) => f.latest_nav !== null).length;

  return (
    <>
      <PageHeader
        eyebrow="Fund Custody & Cash Control"
        title="Fund mandates, cash and NAV position"
        subtitle="Built for the Mutual Fund Rules 2025 — the custodian holds and controls fund cash, independent of the trustee."
        rules={["MF Rules 2025 · Fund cash control", "MF Rules 2025 · Custodian ≠ Trustee"]}
      />

      <StatGrid
        stats={[
          { key: "Funds under custody", value: String(funds.length), hint: "in your scope", tone: "accent" },
          {
            key: "Fund cash controlled",
            value: bdt(totalCash, { compact: true }),
            hint: "custodian-operated accounts",
            tone: "gold",
          },
          { key: "Securities at market", value: bdt(totalSecurities, { compact: true }) },
          {
            key: "NAV published",
            value: `${navPublished} / ${funds.length}`,
            hint: funds.length - navPublished > 0 ? `${funds.length - navPublished} awaiting` : "all current",
          },
        ]}
      />

      {error && <Banner tone="bad" onDismiss={() => setError(null)}>{error}</Banner>}

      <Card title="Funds under custody" hint="Custodian and trustee are separate entities on every mandate">
        <DataTable
          spec={{
            id: "funds",
            label: "Funds",
            columns: [
              { key: "fund_name", label: "Fund", kind: "primary" },
              { key: "amc_name", label: "Asset manager" },
              { key: "trustee_name", label: "Trustee" },
              { key: "custody_account", label: "Custody a/c", kind: "mono" },
              { key: "securities", label: "Securities", kind: "num" },
              { key: "cash", label: "Fund cash", kind: "num" },
              { key: "nav", label: "NAV/unit", kind: "mono" },
              { key: "action", label: "" },
            ],
            rows: funds.map((f) => ({
              fund_name: f.fund_name,
              amc_name: f.amc_name,
              trustee_name: f.trustee_name,
              custody_account: f.custody_account ?? "—",
              securities: bdt(Number(f.securities_value)),
              cash: bdt(Number(f.cash_balance)),
              nav:
                f.latest_nav === null ? (
                  <Pill tone="warn">none published</Pill>
                ) : (
                  `${Number(f.latest_nav).toFixed(4)}`
                ),
              action: (
                <button className="btn btn-sm btn-ghost" onClick={() => openCash(f.id)}>
                  {openId === f.id ? "Hide cash" : `Cash · ${f.bank_accounts} a/c`}
                </button>
              ),
            })),
          }}
        />
      </Card>

      {openId !== null && (
        <Card
          title="Custodian-operated bank accounts"
          hint="MF Rules 2025 — the AMC may not operate these"
        >
          <DataTable
            spec={{
              id: "accounts",
              label: "Accounts",
              columns: [
                { key: "bank_name", label: "Bank", kind: "primary" },
                { key: "account_number", label: "Account", kind: "mono" },
                { key: "account_type", label: "Purpose" },
                { key: "balance", label: "Balance", kind: "num" },
                { key: "state", label: "Status" },
              ],
              rows: accounts.map((a) => ({
                bank_name: a.bank_name,
                account_number: a.account_number,
                account_type: a.account_type,
                balance: bdt(Number(a.balance)),
                state: <Pill tone={a.status === "active" ? "good" : "warn"}>{a.status}</Pill>,
              })),
            }}
          />

          <DataTable
            spec={{
              id: "movements",
              label: "Cash movements",
              columns: [
                { key: "transaction_date", label: "Date", kind: "mono" },
                { key: "flow", label: "Movement", kind: "primary" },
                { key: "counterparty", label: "Counterparty" },
                { key: "reference", label: "Reference", kind: "mono" },
                { key: "account_number", label: "Account", kind: "mono" },
                { key: "amount", label: "Amount", kind: "num" },
              ],
              rows: movements.map((m) => ({
                transaction_date: String(m.transaction_date).slice(0, 10),
                flow: FLOW_LABEL[m.transaction_type] ?? m.transaction_type,
                counterparty: m.counterparty ?? "—",
                reference: m.reference ?? "—",
                account_number: m.account_number,
                amount: (
                  <span style={{ color: Number(m.amount) < 0 ? "var(--bad)" : "var(--good)" }}>
                    {Number(m.amount) < 0 ? "" : "+"}
                    {bdt(Number(m.amount))}
                  </span>
                ),
              })),
            }}
          />
        </Card>
      )}
    </>
  );
}

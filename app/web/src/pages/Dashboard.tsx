import { Link } from "react-router-dom";
import { MODULES } from "../data/modules";
import { Card, PageHeader, Pill, RuleChip } from "../components/ui";
import { Icon } from "../components/icons";
import { useAuth } from "../auth/AuthContext";

const HEADLINE = [
  { key: "Assets under custody", value: "৳48,920 Cr", sub: "312 clients · 1,284 accounts", tone: "accent" as const },
  { key: "Funds under custody", value: "61", sub: "৳3,410 Cr fund cash controlled", tone: "gold" as const, rule: "MF 2025" },
  { key: "Settlement pending", value: "৳1,842 Cr", sub: "T+2 window · 342 instructions", tone: "info" as const },
  { key: "Next BSEC filing", value: "10 Sep", sub: "Rule 15 monthly return", tone: "gold" as const, rule: "Rule 15" },
];

const SETTLEMENT_BARS = [
  { d: "Mon", v: 62 }, { d: "Tue", v: 74 }, { d: "Wed", v: 58 }, { d: "Thu", v: 88 }, { d: "Fri", v: 96 }, { d: "Today", v: 71 },
];

const ATTENTION = [
  { t: "2 fund investment-limit breaches", s: "ICB AMCL Islamic · concentration", tone: "warn" as const, to: "/fund" },
  { t: "6 failed trades in follow-up", s: "1 escalated · CDBL short balance", tone: "bad" as const, to: "/settlement" },
  { t: "14 reconciliation breaks open", s: "3 escalated across cash & securities", tone: "warn" as const, to: "/reconciliation" },
  { t: "9 AML alerts", s: "2 high severity · 1 STR candidate", tone: "warn" as const, to: "/aml" },
];

export function Dashboard() {
  const { user } = useAuth();
  const max = Math.max(...SETTLEMENT_BARS.map((b) => b.v));

  return (
    <>
      <PageHeader
        eyebrow="Operations overview"
        title={`Good morning, ${user?.name.split(" ")[0] ?? "there"}`}
        subtitle="Live view across the custodial book — safekeeping, settlement, fund cash, and compliance in one place."
        rules={["BSEC Rules 2003", "MF Rules 2025"]}
      />

      <div className="statgrid">
        {HEADLINE.map((h) => (
          <div key={h.key} className={`stat ${h.tone === "gold" ? "gold" : h.tone === "info" ? "info" : ""}`}>
            <div className="k">
              {h.key}
              {h.rule ? <span className="rulechip" style={{ padding: "2px 7px", fontSize: 10 }}>{h.rule}</span> : null}
            </div>
            <div className="v">{h.value}</div>
            <div className="d">{h.sub}</div>
          </div>
        ))}
      </div>

      <div className="cols-2-1" style={{ marginBottom: 18 }}>
        <Card title="Settlement value — last 6 sessions" hint="৳ Cr per day">
          <div className="card-pad">
            <div className="bars">
              {SETTLEMENT_BARS.map((b) => (
                <div className="bar" key={b.d}>
                  <i style={{ height: `${(b.v / max) * 100}%` }} />
                  <span>{b.d}</span>
                </div>
              ))}
            </div>
          </div>
        </Card>

        <Card title="Needs attention" hint="4 items">
          <div>
            {ATTENTION.map((a) => (
              <Link to={a.to} key={a.t} className="listrow" style={{ cursor: "pointer" }}>
                <div className="lt">
                  <b>{a.t}</b>
                  <span>{a.s}</span>
                </div>
                <Pill tone={a.tone}>Review</Pill>
              </Link>
            ))}
          </div>
        </Card>
      </div>

      <Card title="Modules" hint="8 live">
        <div className="card-pad">
          <div className="cols-3">
            {MODULES.map((m) => (
              <Link
                to={m.path}
                key={m.key}
                className="card"
                style={{ padding: 16, display: "flex", gap: 13, alignItems: "flex-start", boxShadow: "none" }}
              >
                <span
                  style={{
                    width: 38, height: 38, borderRadius: 10, flex: "none",
                    background: "var(--accent-soft)", color: "var(--accent)",
                    display: "grid", placeItems: "center",
                  }}
                >
                  <Icon name={m.icon} size={19} />
                </span>
                <span>
                  <span style={{ display: "block", fontWeight: 700, color: "var(--head)", fontSize: 14 }}>{m.title}</span>
                  <span style={{ display: "block", color: "var(--muted)", fontSize: 12, marginTop: 3, lineHeight: 1.4 }}>
                    {m.subtitle.slice(0, 78)}…
                  </span>
                  {m.rules?.[0] ? (
                    <span style={{ marginTop: 8, display: "inline-block" }}>
                      <RuleChip>{m.rules[0]}</RuleChip>
                    </span>
                  ) : null}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </Card>
    </>
  );
}

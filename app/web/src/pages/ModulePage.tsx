import { useState } from "react";
import { useParams } from "react-router-dom";
import { MODULE_BY_KEY } from "../data/modules";
import { Card, DataTable, PageHeader, StatGrid } from "../components/ui";

export function ModulePage({ moduleKey }: { moduleKey?: string }) {
  const params = useParams();
  const key = moduleKey ?? params.key ?? "";
  const mod = MODULE_BY_KEY[key];
  const [tab, setTab] = useState(0);

  if (!mod) {
    return (
      <>
        <PageHeader title="Not found" subtitle="This module does not exist." />
      </>
    );
  }

  const active = mod.tables[Math.min(tab, mod.tables.length - 1)];

  return (
    <>
      <PageHeader
        eyebrow={mod.eyebrow}
        title={mod.title}
        subtitle={mod.subtitle}
        rules={mod.rules}
        actions={<button className="btn primary">+ New</button>}
      />

      <StatGrid stats={mod.stats} />

      <Card>
        <div className="tabs">
          {mod.tables.map((t, i) => (
            <button key={t.id} className={i === tab ? "active" : ""} onClick={() => setTab(i)}>
              {t.label}
            </button>
          ))}
        </div>
        <DataTable spec={active} />
        {active.note ? (
          <div style={{ padding: "12px 20px", borderTop: "1px solid var(--line)", color: "var(--faint)", fontSize: 12, fontFamily: "var(--mono)" }}>
            {active.note}
          </div>
        ) : null}
      </Card>
    </>
  );
}

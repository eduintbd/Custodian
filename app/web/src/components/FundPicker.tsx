import { useEffect, useState } from "react";
import { api } from "../lib/api";

export interface Fund {
  id: number;
  fund_code: string;
  fund_name: string;
  amc_name: string;
  trustee_name: string;
}

interface Props {
  value: number | null;
  onChange: (fundId: number) => void;
  onFundsLoaded?: (funds: Fund[]) => void;
}

/**
 * Funds grouped by asset manager, matching how the custodian's book is
 * organised. A user only ever sees funds inside their own scope, so an asset
 * manager's list contains exactly one entry.
 */
export function FundPicker({ value, onChange, onFundsLoaded }: Props) {
  const [funds, setFunds] = useState<Fund[]>([]);

  useEffect(() => {
    let cancelled = false;

    api
      .get<{ funds: Fund[] }>("/funds")
      .then((r) => {
        if (cancelled) return;
        setFunds(r.funds);
        onFundsLoaded?.(r.funds);
        if (value === null && r.funds.length > 0) onChange(r.funds[0]!.id);
      })
      .catch(() => {
        if (!cancelled) setFunds([]);
      });

    return () => {
      cancelled = true;
    };
    // Runs once: the fund list is fixed for a session.
  }, []);

  const byAmc = funds.reduce<Record<string, Fund[]>>((acc, f) => {
    (acc[f.amc_name] ??= []).push(f);
    return acc;
  }, {});

  if (funds.length === 0) {
    return <span className="hint">No funds in your scope</span>;
  }

  return (
    <select
      className="input"
      value={value ?? ""}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label="Fund"
    >
      {Object.entries(byAmc).map(([amc, list]) => (
        <optgroup key={amc} label={amc}>
          {list.map((f) => (
            <option key={f.id} value={f.id}>
              {f.fund_name} ({f.fund_code})
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

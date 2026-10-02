// Formatting helpers — BDT-first, tabular-friendly.

export function bdt(n: number, opts: { compact?: boolean; decimals?: number } = {}): string {
  if (opts.compact) {
    const abs = Math.abs(n);
    if (abs >= 1e7) return `৳${(n / 1e7).toFixed(2)} Cr`;
    if (abs >= 1e5) return `৳${(n / 1e5).toFixed(2)} L`;
    if (abs >= 1e3) return `৳${(n / 1e3).toFixed(1)}K`;
  }
  return `৳${n.toLocaleString("en-US", {
    minimumFractionDigits: opts.decimals ?? 0,
    maximumFractionDigits: opts.decimals ?? 0,
  })}`;
}

export function qty(n: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

export function num(n: number, decimals = 2): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function pct(n: number, decimals = 1): string {
  return `${n.toFixed(decimals)}%`;
}

export function shortDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function initials(name: string): string {
  return name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
}

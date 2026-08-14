import type { CSSProperties } from "react";

const P: Record<string, string> = {
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z",
  vault: "M4 4h16v16H4zM4 4l6 6M20 4l-6 6M12 9a3 3 0 100 6 3 3 0 000-6z",
  swap: "M7 7h11l-3-3M17 17H6l3 3M7 7v10M17 7v10",
  gift: "M20 12v9H4v-9M2 7h20v5H2zM12 22V7M12 7S9 2 6.5 3.5 9 7 12 7zm0 0s3-5 5.5-3.5S15 7 12 7z",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4",
  check: "M20 6L9 17l-5-5",
  doc: "M14 3H6v18h12V7zM14 3l4 4M9 13h6M9 17h6M9 9h2",
  alert: "M12 3l9 16H3zM12 10v4M12 17h.01",
  ledger: "M5 3h11l3 3v15H5zM9 8h6M9 12h6M9 16h4",
  bell: "M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0",
  search: "M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3",
  logout: "M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9",
  moon: "M21 12.8A9 9 0 1111.2 3 7 7 0 0021 12.8z",
};

export function Icon({ name, size = 18, style }: { name: string; size?: number; style?: CSSProperties }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
      aria-hidden="true"
    >
      <path d={P[name] ?? P.grid} />
    </svg>
  );
}

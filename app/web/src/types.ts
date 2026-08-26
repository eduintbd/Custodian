import type { ReactNode } from "react";

export type PillTone = "good" | "warn" | "bad" | "info" | "neutral";

export interface StatSpec {
  key: string;
  value: string;
  hint?: string;
  trend?: { dir: "up" | "down"; label: string };
  tone?: "accent" | "gold" | "info";
  rule?: string;
}

export interface Column {
  key: string;
  label: string;
  align?: "left" | "right";
  kind?: "text" | "num" | "mono" | "pill" | "primary";
  /** for pill columns: map raw value -> tone */
  tone?: Record<string, PillTone>;
}

/**
 * A cell may be a React node so live pages can put a pill or an action button
 * in a column. Static demo data keeps using plain strings and numbers.
 */
export type Row = Record<string, string | number | ReactNode>;

export interface TableSpec {
  id: string;
  label: string;
  columns: Column[];
  rows: Row[];
  note?: ReactNode;
}

export interface ModuleConfig {
  key: string;
  path: string;
  title: string;
  group: string;
  icon: string; // svg path id
  eyebrow: string;
  subtitle: string;
  rules?: string[];
  stats: StatSpec[];
  tables: TableSpec[];
}

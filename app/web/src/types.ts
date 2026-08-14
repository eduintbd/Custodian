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

export type Row = Record<string, string | number>;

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

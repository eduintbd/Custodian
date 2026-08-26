import type { ReactNode } from "react";

interface Props {
  tone: "good" | "warn" | "bad" | "info";
  children: ReactNode;
  onDismiss?: () => void;
}

/**
 * An inline message for the outcome of an action.
 *
 * Refusals are first-class here rather than swallowed: a blocked subscription
 * or a rejected NAV approval is the system working, and the demo depends on
 * that being visible.
 */
export function Banner({ tone, children, onDismiss }: Props) {
  return (
    <div className={`banner ${tone}`} role="status">
      <span>{children}</span>
      {onDismiss && (
        <button className="banner-x" onClick={onDismiss} aria-label="Dismiss">
          ×
        </button>
      )}
    </div>
  );
}

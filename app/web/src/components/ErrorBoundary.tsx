import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Catches a render error and shows what happened.
 *
 * Without this, a thrown error unmounts React and leaves a blank white page,
 * which is indistinguishable from the app failing to load and is the worst
 * thing that can happen during a live demonstration. The recovery button
 * clears the stored session, since a stale one is the most likely cause.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Render error:", error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div style={{ padding: "48px 32px", maxWidth: 720, margin: "0 auto" }}>
        <h1 style={{ marginBottom: 12 }}>Something broke on this screen</h1>
        <p style={{ color: "var(--muted)", marginBottom: 18 }}>
          The page failed to render. The most common cause is a saved session from an
          earlier version of the app.
        </p>
        <pre
          style={{
            background: "var(--surface-2)",
            border: "1px solid var(--line)",
            borderRadius: 10,
            padding: 14,
            fontSize: 12,
            overflow: "auto",
            marginBottom: 18,
          }}
        >
          {error.message}
        </pre>
        <button
          className="btn"
          onClick={() => {
            localStorage.removeItem("custodian.session");
            localStorage.removeItem("custodian.token");
            window.location.href = "/login";
          }}
        >
          Clear session and sign in again
        </button>
      </div>
    );
  }
}

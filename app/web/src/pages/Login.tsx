import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";

/**
 * The seeded demo cast. Kept in sync with supabase/seed.sql — these are real
 * rows in core_users, not a client-side fallback directory.
 */
const DEMO_ACCOUNTS = [
  { username: "ucb.amc", role: "Asset manager · UCB" },
  { username: "edge.amc", role: "Asset manager · Edge" },
  { username: "cust.ops", role: "Custody ops · maker" },
  { username: "cust.mgr", role: "Custody manager · checker" },
  { username: "compliance", role: "Compliance officer" },
  { username: "trustee.sl", role: "Trustee · Sandhani Life" },
];

export function Login() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("cust.ops");
  const [password, setPassword] = useState("custodian");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (user) navigate("/", { replace: true });
  }, [user, navigate]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const draw = () => {
      const r = cv.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      cv.width = r.width * dpr;
      cv.height = r.height * dpr;
      const x = cv.getContext("2d");
      if (!x) return;
      x.scale(dpr, dpr);
      x.clearRect(0, 0, r.width, r.height);
      const gap = 40;
      for (let gx = 0; gx < r.width + gap; gx += gap) {
        for (let gy = 0; gy < r.height + gap; gy += gap) {
          const d = Math.hypot(gx - r.width, gy) / Math.hypot(r.width, r.height);
          x.beginPath();
          x.arc(gx, gy, 1.5, 0, 7);
          // BRAC Bank blue, matching --accent in the light theme.
          x.fillStyle = d < 0.4 ? "#5D96C7" : "#33475b";
          x.globalAlpha = d < 0.4 ? 0.55 * (1 - d) : 0.22;
          x.fill();
        }
      }
      x.globalAlpha = 1;
    };
    draw();
    window.addEventListener("resize", draw);
    return () => window.removeEventListener("resize", draw);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await login(username, password);
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <div className="pitch">
        <canvas ref={canvasRef} />
        <div className="z">
          <div className="brand2">
            <div className="logo">U</div>
            <b>U Fintech Limited</b>
          </div>
          <h1>Custodial Service Automation</h1>
          <p>
            One BSEC-compliant platform for BRAC Bank's custodial operations — safekeeping, settlement,
            corporate actions, fund cash control, reconciliation and regulatory reporting, on a single ledger of truth.
          </p>
          <div className="feats">
            <div className="f"><i /> Segregation & fund-cash control enforced by design</div>
            <div className="f"><i /> Rule 15 filings generated, ready by the 10th</div>
            <div className="f"><i /> Built for the Mutual Fund Rules 2025</div>
          </div>
        </div>
        <div className="foot z">Confidential · Prepared for BRAC Bank PLC · 2026</div>
      </div>

      <div className="panel">
        <form className="form" onSubmit={submit}>
          <h2>Sign in</h2>
          <p className="lead">Access the custodian operations console.</p>

          <div className="field">
            <label htmlFor="u">Username</label>
            <input id="u" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
          </div>
          <div className="field">
            <label htmlFor="p">Password</label>
            <input id="p" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </div>

          {error ? <div style={{ color: "var(--bad)", fontSize: 13, marginBottom: 12 }}>{error}</div> : null}

          <button className="btn primary" disabled={busy} type="submit">
            {busy ? "Signing in…" : "Sign in"}
          </button>

          <div className="hint">
            <b>Demo accounts</b> — password <b>custodian</b> for all. Click one to fill it in.
            <div className="personas">
              {DEMO_ACCOUNTS.map((a) => (
                <button
                  key={a.username}
                  type="button"
                  className={`persona${username === a.username ? " on" : ""}`}
                  onClick={() => {
                    setUsername(a.username);
                    setPassword("custodian");
                    setError("");
                  }}
                >
                  <b>{a.username}</b>
                  <span>{a.role}</span>
                </button>
              ))}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

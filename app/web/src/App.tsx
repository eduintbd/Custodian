import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/AuthContext";
import { Layout } from "./components/Layout";
import { Login } from "./pages/Login";
import { Dashboard } from "./pages/Dashboard";
import { ModulePage } from "./pages/ModulePage";
import { MODULES } from "./data/modules";
import AssetRegistry from "./pages/AssetRegistry";
import UnitRegistry from "./pages/UnitRegistry";
import NavRun from "./pages/NavRun";
import FundCustody from "./pages/FundCustody";
import Compliance from "./pages/Compliance";

function RequireAuth({ children }: { children: JSX.Element }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route path="/" element={<Dashboard />} />

        {/* Live pages backed by the API. Declared before the generated module
            routes so they win if a path ever collides. */}
        <Route path="/asset-registry" element={<AssetRegistry />} />
        <Route path="/unit-registry" element={<UnitRegistry />} />
        <Route path="/nav" element={<NavRun />} />
        <Route path="/fund-custody" element={<FundCustody />} />
        <Route path="/compliance" element={<Compliance />} />

        {/* The static Fund Custody and Regulatory Reporting modules were
            merged into the live pages above; keep the old paths working. */}
        <Route path="/fund" element={<Navigate to="/fund-custody" replace />} />
        <Route path="/regulatory" element={<Navigate to="/compliance" replace />} />

        {MODULES.map((m) => (
          <Route key={m.key} path={m.path} element={<ModulePage moduleKey={m.key} />} />
        ))}
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

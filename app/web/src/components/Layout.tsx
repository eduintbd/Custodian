import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { MODULES } from "../data/modules";
import { useAuth } from "../auth/AuthContext";
import { Icon } from "./icons";
import { initials } from "../lib/format";

const GROUP_ORDER = ["Overview", "Custody operations", "Control & compliance", "Enterprise"];

export function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [theme, setTheme] = useState<"light" | "dark">(
    (document.documentElement.getAttribute("data-theme") as "light" | "dark") || "light"
  );

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    setTheme(next);
  }

  const navGroups = GROUP_ORDER.map((g) => ({
    group: g,
    items:
      g === "Overview"
        ? [{ key: "dashboard", path: "/", title: "Dashboard", icon: "grid" }]
        : MODULES.filter((m) => m.group === g).map((m) => ({ key: m.key, path: m.path, title: m.title, icon: m.icon })),
  })).filter((x) => x.items.length);

  const current =
    location.pathname === "/"
      ? "Dashboard"
      : MODULES.find((m) => location.pathname.startsWith(m.path))?.title ?? "";

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="logo">U</div>
          <div className="bt">
            <b>U Fintech</b>
            <span>CUSTODIAN ERP</span>
          </div>
        </div>
        <nav className="nav">
          {navGroups.map((grp) => (
            <div key={grp.group}>
              <div className="group">{grp.group}</div>
              {grp.items.map((it) => (
                <NavLink
                  key={it.key}
                  to={it.path}
                  end={it.path === "/"}
                  className={({ isActive }: { isActive: boolean }) => (isActive ? "active" : "")}
                >
                  <span className="ic">
                    <Icon name={it.icon} size={18} />
                  </span>
                  {it.title}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidefoot">
          BSEC Custodial Rules 2003<br />
          Mutual Fund Rules 2025
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="crumbs">
            Custodian ERP&nbsp; / &nbsp;<b>{current}</b>
          </div>
          <div className="right">
            <div className="searchbox">
              <Icon name="search" size={15} />
              <input placeholder="Search clients, assets, references…" aria-label="Search" />
            </div>
            <button className="iconbtn" onClick={toggleTheme} aria-label="Toggle theme" title="Toggle theme">
              <Icon name="moon" size={16} />
            </button>
            <button className="iconbtn" aria-label="Notifications" title="Notifications">
              <Icon name="bell" size={16} />
            </button>
            <div className="userchip">
              <div className="avatar">{user ? initials(user.name) : "?"}</div>
              <div className="u">
                <b>{user?.name}</b>
                <span>{user?.role}</span>
              </div>
              <button className="iconbtn" onClick={logout} aria-label="Sign out" title="Sign out">
                <Icon name="logout" size={16} />
              </button>
            </div>
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

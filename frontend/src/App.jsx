import { NavLink, Route, Routes } from "react-router-dom";

import { useApi } from "./api.js";
import { ErrorState, Spinner } from "./components.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import ProductDetail from "./pages/ProductDetail.jsx";
import Products from "./pages/Products.jsx";
import Recall from "./pages/Recall.jsx";
import SupplierDetail from "./pages/SupplierDetail.jsx";
import Suppliers from "./pages/Suppliers.jsx";

const NAV = [
  { to: "/", label: "Dashboard", icon: "M3 13h5v8H3zM10 7h5v14h-5zM17 3h5v18h-5z" },
  { to: "/products", label: "Products", icon: "M12 2 2 7v10l10 5 10-5V7L12 2zm0 2.2 7.5 3.7L12 11.6 4.5 7.9 12 4.2zM4 9.6l7 3.5v6.7l-7-3.5V9.6zm9 10.2v-6.7l7-3.5v6.7l-7 3.5z" },
  { to: "/recall", label: "Recall Simulator", icon: "M12 2 1 21h22L12 2zm0 4.3L19.5 19h-15L12 6.3zM11 10v4h2v-4h-2zm0 6v2h2v-2h-2z" },
  { to: "/suppliers", label: "Suppliers", icon: "M20 8h-3V4H1v13h2a3 3 0 0 0 6 0h6a3 3 0 0 0 6 0h2v-6l-3-3zM6 18.5A1.5 1.5 0 1 1 7.5 17 1.5 1.5 0 0 1 6 18.5zm12 0A1.5 1.5 0 1 1 19.5 17 1.5 1.5 0 0 1 18 18.5zM17 12V9.5h2.2L21 11.3V12h-4z" },
];

function Logo() {
  return (
    <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
      <circle cx="7" cy="16" r="4" fill="#2a78d6" />
      <circle cx="23" cy="7" r="4" fill="#1baf7a" />
      <circle cx="23" cy="25" r="4" fill="#eb6834" />
      <path d="M10 14 20 8.5M10 18 20 23.5" stroke="#898781" strokeWidth="2" />
    </svg>
  );
}

/**
 * The whole app depends on the graph database, so connectivity is checked
 * once up front; every failure mode gets an explicit, friendly screen.
 */
function ConnectionGate({ children }) {
  const { loading, error, reload } = useApi("/api/health");

  if (loading) {
    return (
      <div className="gate">
        <Spinner />
        <p className="muted">Connecting to CognoDB…</p>
      </div>
    );
  }
  if (error) {
    return (
      <div className="gate">
        <ErrorState error={error} onRetry={reload} />
      </div>
    );
  }
  return children;
}

export default function App() {
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <Logo />
          <div>
            <div className="brand-name">ChainSight</div>
            <div className="brand-sub">Supply-chain graph</div>
          </div>
        </div>
        <nav aria-label="Main">
          {NAV.map(({ to, label, icon }) => (
            <NavLink key={to} to={to} end={to === "/"} className="nav-item">
              <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
                <path d={icon} fill="currentColor" />
              </svg>
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          Graph data served live from{" "}
          <a href="https://console.cognodb.com" target="_blank" rel="noreferrer">
            CognoDB
          </a>
        </div>
      </aside>

      <main className="content">
        <ConnectionGate>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/products" element={<Products />} />
            <Route path="/products/:productId" element={<ProductDetail />} />
            <Route path="/recall" element={<Recall />} />
            <Route path="/suppliers" element={<Suppliers />} />
            <Route path="/suppliers/:supplierId" element={<SupplierDetail />} />
            <Route
              path="*"
              element={
                <div className="empty-state">
                  <h2>Page not found</h2>
                  <p className="muted">That route does not exist.</p>
                </div>
              }
            />
          </Routes>
        </ConnectionGate>
      </main>
    </div>
  );
}

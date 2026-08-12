import { useState } from "react";
import { Link, useParams } from "react-router-dom";

import { fetchJson, useApi } from "../api.js";
import {
  Badge,
  Chain,
  ErrorState,
  Loading,
  SoleSourceBadge,
  Spinner,
} from "../components.jsx";

/**
 * "How does this supplier end up inside product X?" — runs the shortestPath
 * traversal on demand and renders the dependency chain.
 */
function TraceWidget({ supplierId, products }) {
  const [productId, setProductId] = useState("");
  const [state, setState] = useState({ status: "idle" });

  const run = async (pid) => {
    setProductId(pid);
    if (!pid) {
      setState({ status: "idle" });
      return;
    }
    setState({ status: "loading" });
    try {
      const data = await fetchJson(
        `/api/trace?supplier_id=${encodeURIComponent(supplierId)}&product_id=${encodeURIComponent(pid)}`
      );
      setState({ status: "done", data });
    } catch (error) {
      setState({ status: "error", error });
    }
  };

  return (
    <section className="card">
      <div className="card-head">
        <h2>Trace a dependency path</h2>
        <p className="muted">
          Runs a <code>shortestPath</code> traversal from this supplier to the product you pick —
          the kind of question a relational schema has no good answer for.
        </p>
      </div>
      <select
        className="input"
        value={productId}
        onChange={(e) => run(e.target.value)}
        aria-label="Pick a product to trace to"
      >
        <option value="">Pick a product…</option>
        {products.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>

      {state.status === "loading" && (
        <div className="trace-result">
          <Spinner />
        </div>
      )}
      {state.status === "error" && (
        <p className="error-detail">{state.error.message}</p>
      )}
      {state.status === "done" &&
        (state.data.found ? (
          <div className="trace-result">
            <p className="muted small">
              {state.data.hops} {state.data.hops === 1 ? "hop" : "hops"}:
            </p>
            <Chain steps={state.data.chain.map((n) => `${n.name}`)} />
          </div>
        ) : (
          <p className="muted trace-result">No path — this supplier does not feed that product.</p>
        ))}
    </section>
  );
}

export default function SupplierDetail() {
  const { supplierId } = useParams();
  const { data, error, loading, reload } = useApi(`/api/suppliers/${supplierId}`);

  if (loading) return <Loading label="Loading supplier…" />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const { supplier, components, products_reached } = data;
  const soleCount = components.filter((c) => c.sole_source).length;

  return (
    <>
      <Link to="/suppliers" className="back-link">
        ← All suppliers
      </Link>
      <header className="page-head">
        <h1>{supplier.name}</h1>
        <p className="muted">
          {supplier.city}, {supplier.country} · reliability{" "}
          {Math.round(supplier.reliability * 100)}%
          {soleCount > 0 && (
            <>
              {" · "}
              <strong>
                sole source for {soleCount} {soleCount === 1 ? "part" : "parts"}
              </strong>
            </>
          )}
        </p>
      </header>

      <section className="card">
        <div className="card-head">
          <h2>Parts supplied</h2>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>Component</th>
              <th className="num">Unit price</th>
              <th className="num">Since</th>
              <th className="num">Products affected</th>
              <th>Sourcing</th>
            </tr>
          </thead>
          <tbody>
            {components.map((row) => (
              <tr key={row.component.id}>
                <td>
                  <div>{row.component.name}</div>
                  <Badge>{row.component.category}</Badge>
                </td>
                <td className="num">${row.unit_price?.toFixed(2)}</td>
                <td className="num">{row.since}</td>
                <td className="num">{row.product_count}</td>
                <td>
                  {row.sole_source ? (
                    <SoleSourceBadge />
                  ) : (
                    <span className="muted small">multi-sourced</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Products this supplier reaches</h2>
          <p className="muted">
            Every finished product that transitively depends on a part from{" "}
            {supplier.name}.
          </p>
        </div>
        {products_reached.length === 0 ? (
          <p className="muted">None — this supplier's parts are not used in any product.</p>
        ) : (
          <div className="chip-row">
            {products_reached.map((p) => (
              <Link key={p.id} to={`/products/${p.id}`} className="supplier-chip">
                {p.name}
              </Link>
            ))}
          </div>
        )}
      </section>

      {products_reached.length > 0 && (
        <TraceWidget supplierId={supplier.id} products={products_reached} />
      )}
    </>
  );
}

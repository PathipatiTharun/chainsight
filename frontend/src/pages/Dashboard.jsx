import { Link } from "react-router-dom";

import { useApi } from "../api.js";
import { Badge, ErrorState, Loading, StatTile } from "../components.jsx";

/** Single-hue horizontal bar list (sequential blue: one measure, magnitude). */
function CountryExposure({ rows }) {
  if (!rows.length) {
    return <p className="muted">No supplier data yet — run the seed script.</p>;
  }
  const max = Math.max(...rows.map((r) => r.products_exposed));
  return (
    <div className="bar-list">
      {rows.map((row) => (
        <div key={row.country} className="bar-row">
          <div className="bar-row-label">{row.country}</div>
          <div className="bar-track">
            <div
              className="bar-fill"
              style={{ width: `${(row.products_exposed / max) * 100}%` }}
            />
          </div>
          <div className="bar-row-value">
            {row.products_exposed}&nbsp;
            <span className="muted">
              {row.products_exposed === 1 ? "product" : "products"} · {row.suppliers}{" "}
              {row.suppliers === 1 ? "supplier" : "suppliers"}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const { data, error, loading, reload } = useApi("/api/dashboard");

  if (loading) return <Loading label="Reading the graph…" />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const { stats, country_exposure, single_source } = data;
  const topRisks = single_source.slice(0, 7);

  return (
    <>
      <header className="page-head">
        <h1>Dashboard</h1>
        <p className="muted">
          A live view of the supply-chain graph: {stats.total_nodes.toLocaleString()} nodes,{" "}
          {stats.total_relationships.toLocaleString()} relationships.
        </p>
      </header>

      <div className="tile-grid">
        <StatTile label="Products" value={stats.nodes.Product ?? 0} />
        <StatTile label="Components" value={stats.nodes.Component ?? 0} />
        <StatTile label="Suppliers" value={stats.nodes.Supplier ?? 0} />
        <StatTile label="Factories" value={stats.nodes.Factory ?? 0} />
        <StatTile label="Shipments" value={stats.nodes.Shipment ?? 0} />
      </div>

      <div className="two-col">
        <section className="card">
          <div className="card-head">
            <h2>Country exposure</h2>
            <p className="muted">
              If every supplier in a country went offline, how many products would be hit?
              (Supplier → Component → sub-assemblies → Product)
            </p>
          </div>
          <CountryExposure rows={country_exposure} />
        </section>

        <section className="card">
          <div className="card-head">
            <h2>Single points of failure</h2>
            <p className="muted">
              Components with exactly one supplier, ranked by downstream blast radius.
            </p>
          </div>
          {topRisks.length === 0 ? (
            <p className="muted">No single-source components found.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Component</th>
                  <th>Sole supplier</th>
                  <th className="num">Products</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {topRisks.map((row) => (
                  <tr key={row.component.id}>
                    <td>
                      <div>{row.component.name}</div>
                      <Badge>{row.component.category}</Badge>
                    </td>
                    <td>
                      <div>{row.supplier.name}</div>
                      <span className="muted small">{row.supplier.country}</span>
                    </td>
                    <td className="num">{row.products_affected}</td>
                    <td>
                      <Link className="link" to={`/recall?component=${row.component.id}`}>
                        Simulate
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {single_source.length > topRisks.length && (
            <p className="muted small">
              +{single_source.length - topRisks.length} more single-source components in the graph.
            </p>
          )}
        </section>
      </div>
    </>
  );
}

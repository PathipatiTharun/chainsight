import { Link } from "react-router-dom";

import { useApi } from "../api.js";
import { CountryTag, EmptyState, ErrorState, Loading } from "../components.jsx";

export default function Suppliers() {
  const { data, error, loading, reload } = useApi("/api/suppliers");

  if (loading) return <Loading label="Loading suppliers…" />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data.length) {
    return (
      <EmptyState
        title="No suppliers yet"
        hint="Run `python manage.py seed` in backend/ to load the demo catalog."
      />
    );
  }

  return (
    <>
      <header className="page-head">
        <h1>Suppliers</h1>
        <p className="muted">
          Ranked by reach — how many finished products each supplier's parts end up in,
          found by traversing the BOM graph.
        </p>
      </header>

      <section className="card">
        <table className="table">
          <thead>
            <tr>
              <th>Supplier</th>
              <th>Location</th>
              <th className="num">Reliability</th>
              <th className="num">Parts supplied</th>
              <th className="num">Products reached</th>
            </tr>
          </thead>
          <tbody>
            {data.map(({ supplier, component_count, products_reached }) => (
              <tr key={supplier.id}>
                <td>
                  <Link className="link" to={`/suppliers/${supplier.id}`}>
                    {supplier.name}
                  </Link>
                </td>
                <td>
                  <CountryTag country={supplier.country} city={supplier.city} />
                  <span className="muted small"> {supplier.city}</span>
                </td>
                <td className="num">{Math.round(supplier.reliability * 100)}%</td>
                <td className="num">{component_count}</td>
                <td className="num">
                  <strong>{products_reached}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

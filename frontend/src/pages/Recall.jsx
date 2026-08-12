import { useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { useApi } from "../api.js";
import {
  Badge,
  Chain,
  EmptyState,
  ErrorState,
  Loading,
  StatTile,
} from "../components.jsx";

/** Lightweight searchable picker over the component list. */
function ComponentPicker({ components, selectedId, onSelect }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const blurTimer = useRef(null);

  const selected = components.find((c) => c.component.id === selectedId);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pool = q
      ? components.filter(({ component }) =>
          `${component.name} ${component.category}`.toLowerCase().includes(q)
        )
      : components;
    return pool.slice(0, 12);
  }, [components, query]);

  return (
    <div className="picker">
      <label className="picker-label" htmlFor="component-search">
        Component to recall
      </label>
      <input
        id="component-search"
        className="input"
        placeholder={selected ? selected.component.name : "Search components… e.g. OLED, battery, modem"}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          blurTimer.current = setTimeout(() => setOpen(false), 150);
        }}
        autoComplete="off"
      />
      {open && (
        <ul className="picker-list" role="listbox">
          {matches.length === 0 && <li className="picker-empty muted">No components match “{query}”.</li>}
          {matches.map(({ component, supplier_count, product_count }) => (
            <li key={component.id}>
              <button
                className="picker-option"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  clearTimeout(blurTimer.current);
                  onSelect(component.id);
                  setQuery("");
                  setOpen(false);
                }}
              >
                <span>
                  {component.name}
                  <Badge>{component.category}</Badge>
                </span>
                <span className="muted small">
                  {supplier_count} {supplier_count === 1 ? "supplier" : "suppliers"} ·{" "}
                  {product_count} {product_count === 1 ? "product" : "products"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ImpactReport({ componentId, componentName }) {
  const { data, error, loading, reload } = useApi(
    `/api/components/${componentId}/impact`
  );

  if (loading) return <Loading label="Tracing the blast radius…" />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const { affected_products, affected_factories, recent_shipments, summary, shipment_window_days } = data;

  if (affected_products.length === 0) {
    return (
      <EmptyState
        title="No downstream impact"
        hint={`${componentName} is not used in any product — nothing to recall.`}
      />
    );
  }

  return (
    <>
      <div className="tile-grid">
        <StatTile label="Products affected" value={summary.products} accent="#d03b3b" />
        <StatTile label="Factories affected" value={summary.factories} />
        <StatTile
          label={`Units shipped · last ${shipment_window_days} days`}
          value={summary.units_shipped}
        />
      </div>

      <section className="card">
        <div className="card-head">
          <h2>Affected products</h2>
          <p className="muted">
            Each row shows the shortest dependency chain from the recalled part to a finished
            product — the multi-hop traversal.
          </p>
        </div>
        <div className="impact-list">
          {affected_products.map(({ product, chain, depth, factories }) => (
            <div key={product.id} className="impact-row">
              <div className="impact-row-head">
                <Link className="link impact-product" to={`/products/${product.id}`}>
                  {product.name}
                </Link>
                <Badge tone="accent">{product.category}</Badge>
                <span className="muted small">
                  {depth} {depth === 1 ? "hop" : "hops"}
                  {factories.length > 0 &&
                    ` · built at ${factories.map((f) => f.name).join(", ")}`}
                </span>
              </div>
              <Chain steps={chain} />
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Recent inbound shipments</h2>
          <p className="muted">
            Physical traceability: which factories received this part in the last{" "}
            {shipment_window_days} days, and from whom.
          </p>
        </div>
        {recent_shipments.length === 0 ? (
          <p className="muted">No shipments of this part in the window.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Factory</th>
                <th className="num">Shipments</th>
                <th className="num">Units</th>
                <th>Latest</th>
              </tr>
            </thead>
            <tbody>
              {recent_shipments.map((row, i) => (
                <tr key={i}>
                  <td>
                    <Link className="link" to={`/suppliers/${row.supplier.id}`}>
                      {row.supplier.name}
                    </Link>{" "}
                    <span className="muted small">({row.supplier.country})</span>
                  </td>
                  <td>
                    {row.factory.name}{" "}
                    <span className="muted small">
                      ({row.factory.city}, {row.factory.country})
                    </span>
                  </td>
                  <td className="num">{row.shipment_count}</td>
                  <td className="num">{row.units.toLocaleString()}</td>
                  <td>{row.latest_shipment}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

export default function Recall() {
  const [params, setParams] = useSearchParams();
  const componentId = params.get("component") || "";
  const { data: components, error, loading, reload } = useApi("/api/components");

  if (loading) return <Loading label="Loading components…" />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const selected = components.find((c) => c.component.id === componentId);

  return (
    <>
      <header className="page-head">
        <h1>Recall Simulator</h1>
        <p className="muted">
          Pick a component and see everything downstream of it: products that contain it (at any
          depth), the factories that build them, and the shipments that carried it.
        </p>
      </header>

      <section className="card">
        <ComponentPicker
          components={components}
          selectedId={componentId}
          onSelect={(id) => setParams({ component: id })}
        />
        {selected && (
          <p className="picker-selection">
            Simulating recall of <strong>{selected.component.name}</strong>{" "}
            <Badge>{selected.component.category}</Badge>
          </p>
        )}
      </section>

      {selected ? (
        <ImpactReport
          componentId={selected.component.id}
          componentName={selected.component.name}
        />
      ) : (
        <EmptyState
          title="No component selected"
          hint="Search above — try a part with a large blast radius, like the Battery Management Board or the A1 Flagship SoC."
        />
      )}
    </>
  );
}

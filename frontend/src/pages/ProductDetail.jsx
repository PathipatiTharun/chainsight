import { useState } from "react";
import { Link, useParams } from "react-router-dom";

import { useApi } from "../api.js";
import {
  Badge,
  CountryTag,
  ErrorState,
  Loading,
  SoleSourceBadge,
} from "../components.jsx";

function BomNode({ node, depth }) {
  const [open, setOpen] = useState(depth < 1);
  const hasChildren = node.children.length > 0;
  const soleSourced = node.kind === "part" && node.suppliers.length === 1;

  return (
    <li className="bom-node">
      <div className="bom-row">
        {hasChildren ? (
          <button
            className="bom-toggle"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-label={open ? "Collapse" : "Expand"}
          >
            <svg
              viewBox="0 0 24 24"
              width="14"
              height="14"
              style={{ transform: open ? "rotate(90deg)" : "none" }}
              aria-hidden="true"
            >
              <path d="M9 5l7 7-7 7-1.4-1.4L13.2 12 7.6 6.4z" fill="currentColor" />
            </svg>
          </button>
        ) : (
          <span className="bom-toggle bom-leaf-dot" aria-hidden="true">
            •
          </span>
        )}
        <span className="bom-name">{node.name}</span>
        {node.quantity > 1 && <span className="bom-qty">×{node.quantity}</span>}
        <Badge tone={node.kind === "assembly" ? "accent" : "neutral"}>
          {node.kind === "assembly" ? "assembly" : node.category}
        </Badge>
        {soleSourced && <SoleSourceBadge />}
        <span className="bom-suppliers">
          {node.suppliers.map((s) => (
            <Link key={s.id} to={`/suppliers/${s.id}`} className="supplier-chip">
              {s.name}
            </Link>
          ))}
        </span>
      </div>
      {hasChildren && open && (
        <ul className="bom-children">
          {node.children.map((child) => (
            <BomNode key={child.id} node={child} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}

export default function ProductDetail() {
  const { productId } = useParams();
  const { data, error, loading, reload } = useApi(`/api/products/${productId}`);

  if (loading) return <Loading label="Walking the bill of materials…" />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const { product, factories, bom, suppliers } = data;

  return (
    <>
      <Link to="/products" className="back-link">
        ← All products
      </Link>
      <header className="page-head">
        <h1>{product.name}</h1>
        <p className="muted">
          {product.sku} · {product.category} · launched {product.launch_year}
          {factories.length > 0 && (
            <>
              {" · assembled at "}
              {factories.map((f, i) => (
                <span key={f.id}>
                  {i > 0 && ", "}
                  <strong>{f.name}</strong> ({f.city}, {f.country})
                </span>
              ))}
            </>
          )}
        </p>
      </header>

      <section className="card">
        <div className="card-head">
          <h2>Bill of materials</h2>
          <p className="muted">
            The full dependency tree — assemblies expand into the parts they are built from.
            Parts flagged <SoleSourceBadge /> have no alternative supplier.
          </p>
        </div>
        {bom.length === 0 ? (
          <p className="muted">This product has no components recorded.</p>
        ) : (
          <ul className="bom-root">
            {bom.map((node) => (
              <BomNode key={node.id} node={node} depth={0} />
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Suppliers behind this product</h2>
          <p className="muted">
            Found by traversing Supplier → Component → sub-assemblies → {product.name} — a
            multi-hop query the graph answers in one pattern.
          </p>
        </div>
        {suppliers.length === 0 ? (
          <p className="muted">No suppliers recorded for this product's parts.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Location</th>
                <th className="num">Parts supplied</th>
              </tr>
            </thead>
            <tbody>
              {suppliers.map(({ supplier, components_supplied }) => (
                <tr key={supplier.id}>
                  <td>
                    <Link className="link" to={`/suppliers/${supplier.id}`}>
                      {supplier.name}
                    </Link>
                  </td>
                  <td>
                    <CountryTag country={supplier.country} city={supplier.city} />
                  </td>
                  <td className="num">{components_supplied}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

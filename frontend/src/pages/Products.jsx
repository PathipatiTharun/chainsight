import { Link } from "react-router-dom";

import { useApi } from "../api.js";
import { Badge, EmptyState, ErrorState, Loading } from "../components.jsx";

export default function Products() {
  const { data, error, loading, reload } = useApi("/api/products");

  if (loading) return <Loading label="Loading products…" />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data.length) {
    return (
      <EmptyState
        title="No products yet"
        hint="Run `python manage.py seed` in backend/ to load the demo catalog."
      />
    );
  }

  return (
    <>
      <header className="page-head">
        <h1>Products</h1>
        <p className="muted">
          Every finished product and the size of its bill of materials. Open one to walk its
          dependency tree.
        </p>
      </header>

      <div className="card-grid">
        {data.map(({ product, factories, component_count }) => (
          <Link key={product.id} to={`/products/${product.id}`} className="product-card">
            <div className="product-card-top">
              <h2>{product.name}</h2>
              <Badge tone="accent">{product.category}</Badge>
            </div>
            <p className="muted small">
              {product.sku} · launched {product.launch_year}
            </p>
            <div className="product-card-stats">
              <span>
                <strong>{component_count}</strong> components
              </span>
              <span className="muted">
                {factories.map((f) => f.name).join(", ") || "No factory assigned"}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}

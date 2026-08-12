/** Shared UI primitives: loading / error / empty states, tiles, badges. */

export function Spinner() {
  return <div className="spinner" role="status" aria-label="Loading" />;
}

export function Loading({ label = "Loading…" }) {
  return (
    <div className="state-block">
      <Spinner />
      <p className="muted">{label}</p>
    </div>
  );
}

const ERROR_COPY = {
  network: {
    title: "API server unreachable",
    hint: "The Django backend is not responding. Start it with `python manage.py runserver` and try again.",
  },
  unconfigured: {
    title: "Database not configured",
    hint: "Copy backend/.env.example to backend/.env and fill in your CognoDB URI and password, then restart the backend.",
  },
  auth: {
    title: "Database authentication failed",
    hint: "CognoDB rejected the credentials in backend/.env. Double-check NEO4J_USERNAME and NEO4J_PASSWORD.",
  },
  unreachable: {
    title: "Database unreachable",
    hint: "CognoDB did not answer. Check that your instance is running in the CognoDB console and that your network allows bolt+s:// traffic.",
  },
};

export function ErrorState({ error, onRetry }) {
  const copy = ERROR_COPY[error?.kind] || {
    title: "Something went wrong",
    hint: error?.message || "Unexpected error.",
  };
  return (
    <div className="state-block error-block" role="alert">
      <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
        <path
          d="M12 2 1 21h22L12 2zm0 4.3L19.5 19h-15L12 6.3zM11 10v4h2v-4h-2zm0 6v2h2v-2h-2z"
          fill="#d03b3b"
        />
      </svg>
      <h2>{copy.title}</h2>
      <p className="muted">{copy.hint}</p>
      {error?.kind && ERROR_COPY[error.kind] && (
        <p className="error-detail">{error.message}</p>
      )}
      {onRetry && (
        <button className="btn" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, hint }) {
  return (
    <div className="state-block">
      <h2>{title}</h2>
      {hint && <p className="muted">{hint}</p>}
    </div>
  );
}

export function StatTile({ label, value, accent }) {
  return (
    <div className="stat-tile">
      <div className="stat-label">{label}</div>
      <div className="stat-value" style={accent ? { color: accent } : undefined}>
        {typeof value === "number" ? value.toLocaleString() : value}
      </div>
    </div>
  );
}

export function Badge({ children, tone = "neutral" }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

/** Status is never conveyed by color alone: icon + label, reserved palette. */
export function SoleSourceBadge() {
  return (
    <span className="badge badge-critical" title="Only one supplier can provide this part">
      <svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true">
        <path d="M12 2 1 21h22L12 2zm-1 8v4h2v-4h-2zm0 6v2h2v-2h-2z" fill="currentColor" />
      </svg>
      sole source
    </span>
  );
}

export function CountryTag({ country, city }) {
  return (
    <span className="country-tag" title={city ? `${city}, ${country}` : country}>
      {country}
    </span>
  );
}

/** A → B → C chain of nodes, used for dependency paths. */
export function Chain({ steps }) {
  return (
    <div className="chain">
      {steps.map((step, i) => (
        <span key={i} className="chain-step-wrap">
          {i > 0 && (
            <svg viewBox="0 0 24 24" width="14" height="14" className="chain-arrow" aria-hidden="true">
              <path d="M5 11h11.2l-4.6-4.6L13 5l7 7-7 7-1.4-1.4 4.6-4.6H5z" fill="currentColor" />
            </svg>
          )}
          <span className={`chain-step ${i === 0 ? "chain-first" : ""} ${i === steps.length - 1 ? "chain-last" : ""}`}>
            {step}
          </span>
        </span>
      ))}
    </div>
  );
}

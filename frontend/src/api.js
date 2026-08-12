import { useCallback, useEffect, useState } from "react";

export class ApiError extends Error {
  constructor(message, { status = 0, kind = "unknown" } = {}) {
    super(message);
    this.status = status;
    this.kind = kind; // "network" | "unconfigured" | "auth" | "unreachable" | …
  }
}

export async function fetchJson(path) {
  let res;
  try {
    res = await fetch(path, { headers: { Accept: "application/json" } });
  } catch {
    throw new ApiError("The API server is not responding.", { kind: "network" });
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(data?.error || `Request failed (${res.status})`, {
      status: res.status,
      kind: data?.kind || "unknown",
    });
  }
  return data;
}

/** Fetch `path` on mount (and when it changes); expose {data, error, loading, reload}. */
export function useApi(path) {
  const [state, setState] = useState({ loading: true, data: null, error: null });

  const load = useCallback(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    fetchJson(path)
      .then((data) => !cancelled && setState({ loading: false, data, error: null }))
      .catch((error) => !cancelled && setState({ loading: false, data: null, error }));
    return () => {
      cancelled = true;
    };
  }, [path]);

  useEffect(load, [load]);
  return { ...state, reload: load };
}

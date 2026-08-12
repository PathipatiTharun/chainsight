"""
Thin wrapper around the official Neo4j driver.

A single driver instance is shared for the process lifetime (the driver
manages its own connection pool). Every failure mode that means "the graph
database cannot answer right now" is normalised into GraphUnavailable so the
view layer can translate it into a friendly 503 response.
"""
import atexit
import threading

from django.conf import settings
from neo4j import GraphDatabase
from neo4j.exceptions import (
    AuthError,
    ConfigurationError,
    ServiceUnavailable,
    SessionExpired,
)


class GraphUnavailable(Exception):
    """The graph database is unreachable, misconfigured, or rejected auth."""

    def __init__(self, message: str, kind: str = "unreachable"):
        super().__init__(message)
        self.kind = kind  # "unconfigured" | "auth" | "unreachable"


_driver = None
_driver_lock = threading.Lock()


def get_driver():
    global _driver
    if _driver is None:
        with _driver_lock:
            if _driver is None:
                if not settings.NEO4J_URI or not settings.NEO4J_PASSWORD:
                    raise GraphUnavailable(
                        "CognoDB connection is not configured. Copy "
                        "backend/.env.example to backend/.env and fill in "
                        "NEO4J_URI and NEO4J_PASSWORD.",
                        kind="unconfigured",
                    )
                try:
                    _driver = GraphDatabase.driver(
                        settings.NEO4J_URI,
                        auth=(settings.NEO4J_USERNAME, settings.NEO4J_PASSWORD),
                        connection_timeout=10,
                        max_connection_pool_size=20,
                    )
                except (ConfigurationError, ValueError) as exc:
                    raise GraphUnavailable(
                        f"Invalid CognoDB connection URI: {exc}",
                        kind="unconfigured",
                    ) from exc
    return _driver


def close_driver():
    global _driver
    if _driver is not None:
        _driver.close()
        _driver = None


atexit.register(close_driver)


def run_query(query: str, params: dict | None = None) -> list[dict]:
    """Run a single parameterised Cypher query and return records as dicts."""
    try:
        records, _, _ = get_driver().execute_query(
            query,
            params or {},
            database_=settings.NEO4J_DATABASE,
        )
        return [record.data() for record in records]
    except AuthError as exc:
        raise GraphUnavailable(
            "CognoDB rejected the credentials. Check NEO4J_USERNAME and "
            "NEO4J_PASSWORD in backend/.env.",
            kind="auth",
        ) from exc
    except (ServiceUnavailable, SessionExpired, OSError) as exc:
        raise GraphUnavailable(
            f"CognoDB is unreachable at the moment: {exc}",
            kind="unreachable",
        ) from exc

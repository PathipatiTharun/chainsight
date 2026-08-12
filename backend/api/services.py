"""
Service layer: runs the Cypher in queries.py and shapes results for the API.

Views stay thin; anything that combines queries or reshapes rows lives here.
"""
from datetime import date, timedelta

from . import db, queries


def health() -> dict:
    db.run_query(queries.HEALTH)
    return {"status": "ok"}


def stats() -> dict:
    nodes = {row["label"]: row["count"] for row in db.run_query(queries.NODE_COUNTS)}
    rels = {row["type"]: row["count"] for row in db.run_query(queries.REL_COUNTS)}
    return {
        "nodes": nodes,
        "relationships": rels,
        "total_nodes": sum(nodes.values()),
        "total_relationships": sum(rels.values()),
    }


def dashboard() -> dict:
    return {
        "stats": stats(),
        "country_exposure": db.run_query(queries.COUNTRY_EXPOSURE),
        "single_source": db.run_query(queries.SINGLE_SOURCE_COMPONENTS),
    }


# ---------------------------------------------------------------------------
# Products
# ---------------------------------------------------------------------------

def list_products() -> list[dict]:
    return db.run_query(queries.LIST_PRODUCTS)


def _build_bom_tree(root_id: str, edges: list[dict], suppliers_by_component: dict) -> list[dict]:
    """Assemble the flat (parent, child, quantity) edge rows into a nested tree."""
    children_of: dict[str, list[dict]] = {}
    for edge in edges:
        node = {
            **edge["child"],
            "quantity": edge["quantity"],
            "suppliers": suppliers_by_component.get(edge["child"]["id"], []),
        }
        children_of.setdefault(edge["parent_id"], []).append(node)

    def attach(parent_id: str, seen: frozenset) -> list[dict]:
        out = []
        for node in sorted(children_of.get(parent_id, []), key=lambda n: n["name"]):
            if node["id"] in seen:  # guard against cycles in bad data
                continue
            out.append({**node, "children": attach(node["id"], seen | {node["id"]})})
        return out

    return attach(root_id, frozenset())


def product_detail(product_id: str) -> dict | None:
    rows = db.run_query(queries.PRODUCT_NODE, {"id": product_id})
    if not rows:
        return None

    edges = db.run_query(queries.PRODUCT_BOM_EDGES, {"id": product_id})
    supplier_rows = db.run_query(queries.PRODUCT_COMPONENT_SUPPLIERS, {"id": product_id})
    suppliers_by_component = {
        row["component_id"]: row["suppliers"] for row in supplier_rows
    }

    return {
        "product": rows[0]["product"],
        "factories": rows[0]["factories"],
        "bom": _build_bom_tree(product_id, edges, suppliers_by_component),
        "suppliers": db.run_query(queries.PRODUCT_SUPPLIERS, {"id": product_id}),
    }


# ---------------------------------------------------------------------------
# Components & recall impact
# ---------------------------------------------------------------------------

def list_components() -> list[dict]:
    return db.run_query(queries.LIST_COMPONENTS)


def component_impact(component_id: str, shipment_window_days: int = 90) -> dict:
    since = (date.today() - timedelta(days=shipment_window_days)).isoformat()
    impact = db.run_query(queries.COMPONENT_IMPACT, {"id": component_id})
    shipments = db.run_query(
        queries.COMPONENT_SHIPMENTS, {"id": component_id, "since": since}
    )

    factories = {f["id"]: f for row in impact for f in row["factories"]}
    return {
        "affected_products": impact,
        "affected_factories": sorted(factories.values(), key=lambda f: f["name"]),
        "recent_shipments": shipments,
        "shipment_window_days": shipment_window_days,
        "summary": {
            "products": len(impact),
            "factories": len(factories),
            "units_shipped": sum(row["units"] or 0 for row in shipments),
        },
    }


# ---------------------------------------------------------------------------
# Suppliers & risk
# ---------------------------------------------------------------------------

def list_suppliers() -> list[dict]:
    return db.run_query(queries.LIST_SUPPLIERS)


def supplier_detail(supplier_id: str) -> dict | None:
    rows = db.run_query(queries.SUPPLIER_NODE, {"id": supplier_id})
    if not rows:
        return None
    return {
        "supplier": rows[0]["supplier"],
        "components": db.run_query(queries.SUPPLIER_COMPONENTS, {"id": supplier_id}),
        "products_reached": [
            row["product"]
            for row in db.run_query(queries.SUPPLIER_PRODUCTS_REACHED, {"id": supplier_id})
        ],
    }


def trace(supplier_id: str, product_id: str) -> dict:
    rows = db.run_query(
        queries.TRACE_SUPPLIER_TO_PRODUCT,
        {"supplier_id": supplier_id, "product_id": product_id},
    )
    if not rows:
        return {"found": False, "chain": [], "hops": 0}
    return {"found": True, **rows[0]}

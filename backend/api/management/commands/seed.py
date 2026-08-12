"""
Seed CognoDB with the ChainSight supply-chain graph.

Usage:
    python manage.py seed                     # wipe + load everything
    python manage.py seed --shipments 15      # ~15 shipments per supply lane

Loads the hand-curated catalog (api/catalog.py) and then generates a
deterministic 18-month shipment history on top of it (seeded RNG, so every
run produces the same graph). Everything is inserted with parameterised,
batched UNWIND statements.
"""
import random
from datetime import date, timedelta

from django.core.management.base import BaseCommand, CommandError

from api import catalog
from api.db import GraphUnavailable, run_query

RNG_SEED = 42
WIPE_BATCH = 500
INSERT_BATCH = 500

CONSTRAINTS = [
    "CREATE CONSTRAINT product_id IF NOT EXISTS FOR (p:Product) REQUIRE p.id IS UNIQUE",
    "CREATE CONSTRAINT component_id IF NOT EXISTS FOR (c:Component) REQUIRE c.id IS UNIQUE",
    "CREATE CONSTRAINT supplier_id IF NOT EXISTS FOR (s:Supplier) REQUIRE s.id IS UNIQUE",
    "CREATE CONSTRAINT factory_id IF NOT EXISTS FOR (f:Factory) REQUIRE f.id IS UNIQUE",
    "CREATE CONSTRAINT shipment_id IF NOT EXISTS FOR (sh:Shipment) REQUIRE sh.id IS UNIQUE",
]


class Command(BaseCommand):
    help = "Wipe the graph and load the ChainSight seed dataset into CognoDB."

    def add_arguments(self, parser):
        parser.add_argument(
            "--shipments",
            type=int,
            default=12,
            help="Average shipments generated per supplier→component→factory lane (default 12)",
        )

    def handle(self, *args, **options):
        rng = random.Random(RNG_SEED)
        try:
            self.create_constraints()
            self.wipe()
            self.load_catalog(rng)
            count = self.load_shipments(rng, options["shipments"])
        except GraphUnavailable as exc:
            raise CommandError(f"Cannot reach CognoDB: {exc}") from exc

        stats = run_query("MATCH (n) RETURN count(n) AS nodes")[0]
        rels = run_query("MATCH ()-[r]->() RETURN count(r) AS rels")[0]
        self.stdout.write(self.style.SUCCESS(
            f"Seed complete: {stats['nodes']} nodes, {rels['rels']} relationships "
            f"({count} shipments)."
        ))

    # ------------------------------------------------------------------

    def create_constraints(self):
        for statement in CONSTRAINTS:
            try:
                run_query(statement)
            except Exception as exc:  # constraint syntax may vary by server
                self.stdout.write(self.style.WARNING(
                    f"Constraint skipped ({exc.__class__.__name__}): {statement}"
                ))

    def wipe(self):
        self.stdout.write("Wiping existing graph…")
        total = 0
        while True:
            rows = run_query(
                "MATCH (n) WITH n LIMIT $batch DETACH DELETE n RETURN count(*) AS deleted",
                {"batch": WIPE_BATCH},
            )
            deleted = rows[0]["deleted"] if rows else 0
            total += deleted
            if deleted < WIPE_BATCH:
                break
        self.stdout.write(f"  removed {total} nodes")

    def batched(self, rows, query, key="rows"):
        for i in range(0, len(rows), INSERT_BATCH):
            run_query(query, {key: rows[i:i + INSERT_BATCH]})

    def load_catalog(self, rng):
        self.stdout.write("Loading catalog…")

        self.batched(
            [
                {"id": cid, "name": name, "category": cat, "kind": kind,
                 "unit_cost": cost, "lead_time_days": lead}
                for cid, name, cat, kind, cost, lead in catalog.COMPONENTS
            ],
            """
            UNWIND $rows AS row
            MERGE (c:Component {id: row.id})
            SET c.name = row.name, c.category = row.category, c.kind = row.kind,
                c.unit_cost = row.unit_cost, c.lead_time_days = row.lead_time_days
            """,
        )

        self.batched(
            [
                {"id": pid, "name": name, "category": cat, "sku": sku, "launch_year": year}
                for pid, name, cat, sku, year in catalog.PRODUCTS
            ],
            """
            UNWIND $rows AS row
            MERGE (p:Product {id: row.id})
            SET p.name = row.name, p.category = row.category,
                p.sku = row.sku, p.launch_year = row.launch_year
            """,
        )

        self.batched(
            [
                {"id": sid, "name": name, "country": country, "city": city,
                 "reliability": round(rng.uniform(0.88, 0.995), 3)}
                for sid, name, country, city in catalog.SUPPLIERS
            ],
            """
            UNWIND $rows AS row
            MERGE (s:Supplier {id: row.id})
            SET s.name = row.name, s.country = row.country,
                s.city = row.city, s.reliability = row.reliability
            """,
        )

        self.batched(
            [
                {"id": fid, "name": name, "country": country, "city": city}
                for fid, name, country, city in catalog.FACTORIES
            ],
            """
            UNWIND $rows AS row
            MERGE (f:Factory {id: row.id})
            SET f.name = row.name, f.country = row.country, f.city = row.city
            """,
        )

        # BOM edges: component -> component (sub-assembly membership)
        self.batched(
            [
                {"child": child, "parent": parent, "quantity": qty}
                for parent, children in catalog.ASSEMBLY_BOMS.items()
                for child, qty in children
            ],
            """
            UNWIND $rows AS row
            MATCH (child:Component {id: row.child})
            MATCH (parent:Component {id: row.parent})
            MERGE (child)-[u:USED_IN]->(parent)
            SET u.quantity = row.quantity
            """,
        )

        # BOM edges: component -> product (top level)
        self.batched(
            [
                {"child": child, "parent": parent, "quantity": qty}
                for parent, children in catalog.PRODUCT_BOMS.items()
                for child, qty in children
            ],
            """
            UNWIND $rows AS row
            MATCH (child:Component {id: row.child})
            MATCH (parent:Product {id: row.parent})
            MERGE (child)-[u:USED_IN]->(parent)
            SET u.quantity = row.quantity
            """,
        )

        # Supply lanes with per-supplier pricing
        unit_cost = {cid: cost for cid, _, _, _, cost, _ in catalog.COMPONENTS}
        self.batched(
            [
                {
                    "supplier": sid,
                    "component": cid,
                    "since": rng.randint(2018, 2024),
                    "unit_price": round(unit_cost[cid] * rng.uniform(0.92, 1.08), 2),
                }
                for cid, sids in catalog.SUPPLY_MAP.items()
                for sid in sids
            ],
            """
            UNWIND $rows AS row
            MATCH (s:Supplier {id: row.supplier})
            MATCH (c:Component {id: row.component})
            MERGE (s)-[r:SUPPLIES]->(c)
            SET r.since = row.since, r.unit_price = row.unit_price
            """,
        )

        self.batched(
            [
                {"product": pid, "factory": fid}
                for pid, fids in catalog.ASSEMBLY_SITES.items()
                for fid in fids
            ],
            """
            UNWIND $rows AS row
            MATCH (p:Product {id: row.product})
            MATCH (f:Factory {id: row.factory})
            MERGE (p)-[:ASSEMBLED_AT]->(f)
            """,
        )
        self.stdout.write("  catalog loaded")

    # ------------------------------------------------------------------

    def load_shipments(self, rng, per_lane: int) -> int:
        """
        Generate a plausible shipment history: each supplier ships each
        component it supplies to every factory that assembles a product
        (transitively) containing that component.
        """
        self.stdout.write("Generating shipment history…")

        # leaf component -> set of products that transitively contain it
        parents: dict[str, list[str]] = {}
        for parent, children in catalog.ASSEMBLY_BOMS.items():
            for child, _ in children:
                parents.setdefault(child, []).append(parent)
        for product, children in catalog.PRODUCT_BOMS.items():
            for child, _ in children:
                parents.setdefault(child, []).append(product)

        product_ids = {pid for pid, *_ in catalog.PRODUCTS}

        def reachable_products(cid: str) -> set[str]:
            found, stack, seen = set(), [cid], set()
            while stack:
                node = stack.pop()
                for parent in parents.get(node, []):
                    if parent in product_ids:
                        found.add(parent)
                    elif parent not in seen:
                        seen.add(parent)
                        stack.append(parent)
            return found

        today = date.today()
        rows, seq = [], 0
        for cid, sids in catalog.SUPPLY_MAP.items():
            factories = sorted({
                fid
                for pid in reachable_products(cid)
                for fid in catalog.ASSEMBLY_SITES[pid]
            })
            for sid in sids:
                for fid in factories:
                    for _ in range(rng.randint(max(per_lane - 5, 3), per_lane + 5)):
                        seq += 1
                        shipped = today - timedelta(days=rng.randint(0, 540))
                        rows.append({
                            "id": f"shp-{seq:05d}",
                            "supplier": sid,
                            "component": cid,
                            "factory": fid,
                            "lot_code": f"LOT-{shipped.year}{shipped.month:02d}-{seq:04d}",
                            "shipped_on": shipped.isoformat(),
                            "quantity": rng.randrange(2_000, 60_000, 500),
                        })

        self.batched(
            rows,
            """
            UNWIND $rows AS row
            MATCH (s:Supplier {id: row.supplier})
            MATCH (c:Component {id: row.component})
            MATCH (f:Factory {id: row.factory})
            CREATE (sh:Shipment {id: row.id, lot_code: row.lot_code,
                                 shipped_on: row.shipped_on, quantity: row.quantity})
            CREATE (s)-[:SHIPPED]->(sh)
            CREATE (sh)-[:OF_COMPONENT]->(c)
            CREATE (sh)-[:TO_FACTORY]->(f)
            """,
        )
        self.stdout.write(f"  {len(rows)} shipments created")
        return len(rows)

# ChainSight — Supply-Chain Dependency Tracer

A graph-database application built on **CognoDB** (openCypher over Bolt, official Neo4j drivers)
for the Wexa AI take-home assignment.

ChainSight models the supply chain of a fictional consumer-electronics brand: suppliers feed
components, components nest into sub-assemblies, sub-assemblies become products, products are
built at factories, and shipments record which parts physically moved where. The app answers the
questions supply-chain teams actually ask:

- **Recall simulation** — "This part is defective. Which finished products contain it, through any
  depth of sub-assemblies? Which factories received it, and in what quantities?"
- **Risk analysis** — "Which components have a single supplier, and how many products would that
  single point of failure take down?"
- **Geographic exposure** — "If every supplier in one country went offline, what ships late?"
- **Dependency tracing** — "*How* exactly does Supplier X end up inside Product Y?"

> **Live demo:** [chainsight-o0as.onrender.com](https://chainsight-o0as.onrender.com) *(free tier — first load after idle takes ~1 min while the server wakes)* · **Screen recording:** [watch the demo](https://drive.google.com/file/d/1-syu-09KqImv_GTT6ONTebzMVgmGNbae/view?usp=sharing)

## Why a graph database?

A bill of materials is a **recursive DAG**: a battery cell is used in a battery pack, which is used
in three phones and a tablet; the same BMS board appears in five different packs. The questions
that matter are all *reachability* questions over that DAG.

In a relational schema this means a `bom_edges(parent_id, child_id, qty)` table and a **recursive
CTE for every question** — with cycle guards, depth bookkeeping, and no way to get "the actual
path" without string-aggregating IDs. Ranking suppliers by transitive reach becomes a recursive
CTE *inside* a grouped join. Shortest-path ("how does this supplier reach this product?") is
effectively a stored-procedure project.

In Cypher, each of those is one readable pattern:

```cypher
-- Everything downstream of a recalled part, with the path that gets there
MATCH path = (c:Component {id: $id})-[:USED_IN*1..6]->(p:Product)
RETURN p, [n IN nodes(path) | n.name] AS chain, length(path) AS depth
```

The traversal *is* the query plan: no joins proportional to depth, paths are first-class values
(`nodes(path)`, `length(path)`), and `shortestPath()` is built in. The schema also grows without
migrations — adding `Shipment` nodes for lot traceability touched zero existing structures.

## Data model

```mermaid
graph LR
    S[Supplier<br/><small>id, name, country, city, reliability</small>]
    C[Component<br/><small>id, name, category, kind,<br/>unit_cost, lead_time_days</small>]
    P[Product<br/><small>id, name, category, sku, launch_year</small>]
    F[Factory<br/><small>id, name, country, city</small>]
    SH[Shipment<br/><small>id, lot_code, shipped_on, quantity</small>]

    S -- "SUPPLIES<br/><small>since, unit_price</small>" --> C
    C -- "USED_IN ×N<br/><small>quantity</small> (recursive)" --> C
    C -- "USED_IN<br/><small>quantity</small>" --> P
    P -- "ASSEMBLED_AT" --> F
    S -- "SHIPPED" --> SH
    SH -- "OF_COMPONENT" --> C
    SH -- "TO_FACTORY" --> F
```

- `Component.kind` is `part` (bought from suppliers) or `assembly` (built in-house from other
  components). `USED_IN` edges form the BOM DAG — parts feed assemblies, assemblies feed products,
  and shared parts (BMS boards, camera modules) legitimately have many parents.
- `Shipment` nodes give the recall simulator *physical* traceability: not just "this product
  contains the part" but "these factories received 480,000 units of it in the last 90 days."

**Seed scale:** ~2,200 nodes / ~6,500 relationships — a curated catalog (8 products, 75 components,
22 suppliers, 5 factories) plus a deterministic 18-month shipment history (seeded RNG, so every
run builds the identical graph).

## The main queries

All Cypher lives in [`backend/api/queries.py`](backend/api/queries.py) — parameterised (`$param`)
and executed through the official `neo4j` Python driver. No string concatenation anywhere.

| Query | What it shows |
|---|---|
| `COMPONENT_IMPACT` | **The multi-hop centerpiece.** Variable-length traversal `(:Component)-[:USED_IN*1..6]->(:Product)` returning each affected product with its shortest dependency chain and depth. Powers the Recall Simulator. |
| `COMPONENT_SHIPMENTS` | Joins the logistics layer: which factories received the recalled part, from which suppliers, in a date window. |
| `SINGLE_SOURCE_COMPONENTS` | Aggregation + traversal: components with exactly one supplier, ranked by how many products a failure would reach (blast radius). |
| `COUNTRY_EXPOSURE` | 3+ hops (`Supplier → Component → …assemblies… → Product`) grouped by country — the geographic concentration view. |
| `TRACE_SUPPLIER_TO_PRODUCT` | `shortestPath((s)-[:SUPPLIES\|USED_IN*..12]->(p))` — returns the actual chain of nodes connecting a supplier to a product. The clearest "relational databases find this awkward" example. |
| `PRODUCT_BOM_EDGES` | Collects every `USED_IN` edge in a product's subtree in one query; Python assembles the nested tree for the UI. |

## Project structure

```
backend/
  config/               Django project (settings, urls, wsgi)
  api/
    db.py               Driver singleton; all failures normalised to GraphUnavailable
    queries.py          Every Cypher statement, documented
    services.py         Runs queries, shapes results (e.g. BOM tree assembly)
    views.py            Thin JSON endpoints; GraphUnavailable → friendly 503
    catalog.py          The hand-curated seed catalog
    management/commands/seed.py   `python manage.py seed`
frontend/
  src/
    api.js              fetch wrapper + useApi hook with typed errors
    App.jsx             Shell, nav, connection gate
    components.jsx      Loading / error / empty states, tiles, badges, chains
    pages/              Dashboard, Products, ProductDetail, Recall, Suppliers, SupplierDetail
Dockerfile              Two-stage build: node builds UI → python serves API + static UI
```

**Layering:** views never touch the driver; services never build JSON responses; Cypher never
leaves `queries.py`. Database-down, bad-credentials, and not-configured are three distinct error
kinds, surfaced as three distinct screens in the UI (with retry) — kill the database mid-session
and the app degrades gracefully rather than crashing.

## Setup

### 1. Create a CognoDB instance

1. Sign up at [console.cognodb.com/signup](https://console.cognodb.com/signup) (free tier, no card).
2. Create a free **c0** instance, pick a region — it provisions in under a minute.
3. Copy the connection URI (`bolt+s://<instance-id>.databases.cognodb.cloud`) and the generated
   password for user `cognodb`. **The password is shown exactly once.**

### 2. Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate          # Windows   (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt
copy .env.example .env          # then edit .env with your URI + password
python manage.py seed           # loads the full graph (~10 s)
python manage.py runserver
```

### 3. Frontend

```bash
cd frontend
npm install
npm run dev                     # http://localhost:5173 (proxies /api to :8000)
```

For a production-style single process: `npm run build`, then Django serves the built app at
[http://127.0.0.1:8000](http://127.0.0.1:8000) via WhiteNoise.

## Deployment (Render free tier)

The repo ships a two-stage `Dockerfile` (Node builds the UI, Python serves everything on `$PORT`).

1. Push to GitHub → Render → **New Web Service** → pick the repo → runtime **Docker**.
2. Set environment variables: `NEO4J_URI`, `NEO4J_USERNAME=cognodb`, `NEO4J_PASSWORD`,
   `DJANGO_SECRET_KEY` (any long random string), `DJANGO_DEBUG=false`,
   `DJANGO_ALLOWED_HOSTS=<your-app>.onrender.com`.
3. Deploy. Seed once from your machine (the seed script talks straight to CognoDB Cloud, so
   running it locally populates the hosted app's database).

## Screenshots

| | |
|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![Recall simulator](docs/screenshots/recall.png) |
| ![Product BOM](docs/screenshots/product.png) | ![Supplier detail](docs/screenshots/supplier.png) |

---

*Built with Django 5, React 18 (Vite), and the official `neo4j` Python driver. AI-assisted
(Claude Code) — every line reviewed and defensible.*

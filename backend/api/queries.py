"""
Every Cypher statement used by the application, in one reviewable place.

All statements are parameterised ($param) and executed through the official
Neo4j driver — no string-concatenated Cypher anywhere.

Graph model
    (Supplier)-[:SUPPLIES {since, unit_price}]->(Component)
    (Component)-[:USED_IN {quantity}]->(Component)   # sub-assembly -> assembly
    (Component)-[:USED_IN {quantity}]->(Product)     # top-level part -> product
    (Product)-[:ASSEMBLED_AT]->(Factory)
    (Supplier)-[:SHIPPED]->(Shipment)-[:OF_COMPONENT]->(Component)
    (Shipment)-[:TO_FACTORY]->(Factory)

The BOM (bill of materials) is a DAG of USED_IN edges: leaf parts feed
sub-assemblies, sub-assemblies feed products. Variable-length patterns
(`-[:USED_IN*1..6]->`) are what make impact analysis a one-line traversal
here versus a recursive CTE in SQL.
"""

HEALTH = "RETURN 1 AS ok"

NODE_COUNTS = """
MATCH (n)
UNWIND labels(n) AS label
RETURN label, count(*) AS count
ORDER BY label
"""

REL_COUNTS = """
MATCH ()-[r]->()
RETURN type(r) AS type, count(*) AS count
ORDER BY type
"""

# --------------------------------------------------------------------------
# Products
# --------------------------------------------------------------------------

LIST_PRODUCTS = """
MATCH (p:Product)
OPTIONAL MATCH (p)-[:ASSEMBLED_AT]->(f:Factory)
WITH p, collect(f{.id, .name, .country, .city}) AS factories
OPTIONAL MATCH (c:Component)-[:USED_IN*1..6]->(p)
RETURN p{.*} AS product,
       factories,
       count(DISTINCT c) AS component_count
ORDER BY p.name
"""

PRODUCT_NODE = """
MATCH (p:Product {id: $id})
OPTIONAL MATCH (p)-[:ASSEMBLED_AT]->(f:Factory)
RETURN p{.*} AS product, collect(f{.id, .name, .country, .city}) AS factories
"""

# Every USED_IN edge in the subtree rooted at the product. The tree itself is
# assembled in Python from these (parent, child, quantity) rows.
PRODUCT_BOM_EDGES = """
MATCH (p:Product {id: $id})
MATCH (p)<-[:USED_IN*0..5]-(parent)
MATCH (child:Component)-[u:USED_IN]->(parent)
RETURN DISTINCT parent.id AS parent_id,
       child{.id, .name, .category, .kind, .unit_cost, .lead_time_days} AS child,
       u.quantity AS quantity
"""

# Which suppliers feed each component anywhere in this product's BOM.
PRODUCT_COMPONENT_SUPPLIERS = """
MATCH (p:Product {id: $id})<-[:USED_IN*1..6]-(c:Component)
OPTIONAL MATCH (s:Supplier)-[:SUPPLIES]->(c)
RETURN c.id AS component_id,
       [sup IN collect(DISTINCT s) WHERE sup IS NOT NULL |
        sup{.id, .name, .country}] AS suppliers
"""

# Multi-hop (2+): Supplier -> Component -> ... -> Product supplier rollup.
PRODUCT_SUPPLIERS = """
MATCH (p:Product {id: $id})<-[:USED_IN*1..6]-(c:Component)<-[:SUPPLIES]-(s:Supplier)
RETURN s{.id, .name, .country, .city, .reliability} AS supplier,
       count(DISTINCT c) AS components_supplied
ORDER BY components_supplied DESC, supplier.name
"""

# --------------------------------------------------------------------------
# Components & recall impact
# --------------------------------------------------------------------------

LIST_COMPONENTS = """
MATCH (c:Component)
OPTIONAL MATCH (s:Supplier)-[:SUPPLIES]->(c)
WITH c, count(DISTINCT s) AS supplier_count
OPTIONAL MATCH (c)-[:USED_IN*1..6]->(p:Product)
RETURN c{.*} AS component,
       supplier_count,
       count(DISTINCT p) AS product_count
ORDER BY c.name
"""

# The recall "blast radius": every product that transitively contains the
# component, with the shortest dependency chain that gets there. This is the
# query a relational schema finds awkward — arbitrary-depth BOM traversal.
COMPONENT_IMPACT = """
MATCH path = (c:Component {id: $id})-[:USED_IN*1..6]->(p:Product)
WITH p, path
ORDER BY length(path)
WITH p,
     collect([n IN nodes(path) | n.name])[0] AS chain,
     min(length(path)) AS depth
OPTIONAL MATCH (p)-[:ASSEMBLED_AT]->(f:Factory)
RETURN p{.*} AS product,
       chain,
       depth,
       collect(f{.id, .name, .country, .city}) AS factories
ORDER BY depth, product.name
"""

# Physical traceability for a recall: which factories actually received
# shipments of this component since a given date, from whom, and how many
# units. (Dates are ISO-8601 strings, so string comparison is chronological.)
COMPONENT_SHIPMENTS = """
MATCH (s:Supplier)-[:SHIPPED]->(sh:Shipment)-[:OF_COMPONENT]->(c:Component {id: $id})
MATCH (sh)-[:TO_FACTORY]->(f:Factory)
WHERE sh.shipped_on >= $since
RETURN s{.id, .name, .country} AS supplier,
       f{.id, .name, .country, .city} AS factory,
       count(sh) AS shipment_count,
       sum(sh.quantity) AS units,
       max(sh.shipped_on) AS latest_shipment
ORDER BY units DESC
"""

# --------------------------------------------------------------------------
# Suppliers & risk
# --------------------------------------------------------------------------

LIST_SUPPLIERS = """
MATCH (s:Supplier)
OPTIONAL MATCH (s)-[:SUPPLIES]->(c:Component)
WITH s, count(DISTINCT c) AS component_count
OPTIONAL MATCH (s)-[:SUPPLIES]->(:Component)-[:USED_IN*1..6]->(p:Product)
RETURN s{.*} AS supplier,
       component_count,
       count(DISTINCT p) AS products_reached
ORDER BY products_reached DESC, supplier.name
"""

SUPPLIER_NODE = """
MATCH (s:Supplier {id: $id})
RETURN s{.*} AS supplier
"""

# What the supplier provides, and whether they are the only source for it.
SUPPLIER_COMPONENTS = """
MATCH (s:Supplier {id: $id})-[sup:SUPPLIES]->(c:Component)
OPTIONAL MATCH (other:Supplier)-[:SUPPLIES]->(c)
WITH s, c, sup, count(DISTINCT other) AS total_sources
OPTIONAL MATCH (c)-[:USED_IN*1..6]->(p:Product)
RETURN c{.*} AS component,
       sup.since AS since,
       sup.unit_price AS unit_price,
       total_sources = 1 AS sole_source,
       count(DISTINCT p) AS product_count
ORDER BY sole_source DESC, c.name
"""

SUPPLIER_PRODUCTS_REACHED = """
MATCH (s:Supplier {id: $id})-[:SUPPLIES]->(:Component)-[:USED_IN*1..6]->(p:Product)
RETURN DISTINCT p{.id, .name, .category, .sku} AS product
ORDER BY product.name
"""

# Components with exactly one supplier, ranked by how many products would be
# hit if that single source failed.
SINGLE_SOURCE_COMPONENTS = """
MATCH (s:Supplier)-[:SUPPLIES]->(c:Component)
WITH c, collect(DISTINCT s) AS sources
WHERE size(sources) = 1
WITH c, sources[0] AS sole_supplier
OPTIONAL MATCH (c)-[:USED_IN*1..6]->(p:Product)
RETURN c{.id, .name, .category} AS component,
       sole_supplier{.id, .name, .country} AS supplier,
       count(DISTINCT p) AS products_affected
ORDER BY products_affected DESC, component.name
"""

# Geographic concentration: if a country goes offline, what is exposed?
# Three hops: Supplier -> Component -> (sub-assemblies…) -> Product.
COUNTRY_EXPOSURE = """
MATCH (s:Supplier)-[:SUPPLIES]->(:Component)-[:USED_IN*1..6]->(p:Product)
RETURN s.country AS country,
       count(DISTINCT s) AS suppliers,
       count(DISTINCT p) AS products_exposed
ORDER BY products_exposed DESC, suppliers DESC
"""

# Shortest dependency chain from a supplier to a product — a graph-native
# question ("HOW does supplier X end up inside product Y?") that has no
# pleasant relational equivalent.
TRACE_SUPPLIER_TO_PRODUCT = """
MATCH (s:Supplier {id: $supplier_id}), (p:Product {id: $product_id})
MATCH path = shortestPath((s)-[:SUPPLIES|USED_IN*..12]->(p))
RETURN [n IN nodes(path) | {name: n.name, label: labels(n)[0]}] AS chain,
       length(path) AS hops
"""

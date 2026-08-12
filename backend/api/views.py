"""
API views. Each endpoint returns JSON; GraphUnavailable is translated into a
503 with a machine-readable `kind` so the frontend can show the right state.
"""
from functools import wraps

from django.conf import settings
from django.http import FileResponse, HttpResponse, JsonResponse

from . import services
from .db import GraphUnavailable


def api(handler):
    @wraps(handler)
    def wrapper(request, *args, **kwargs):
        if request.method != "GET":
            return JsonResponse({"error": "Method not allowed"}, status=405)
        try:
            payload = handler(request, *args, **kwargs)
        except GraphUnavailable as exc:
            return JsonResponse(
                {"error": str(exc), "kind": exc.kind}, status=503
            )
        if payload is None:
            return JsonResponse({"error": "Not found"}, status=404)
        return JsonResponse(payload, safe=False)

    return wrapper


@api
def health(request):
    return services.health()


@api
def dashboard(request):
    return services.dashboard()


@api
def products(request):
    return services.list_products()


@api
def product_detail(request, product_id: str):
    return services.product_detail(product_id)


@api
def components(request):
    return services.list_components()


@api
def component_impact(request, component_id: str):
    try:
        window = int(request.GET.get("window_days", 90))
    except ValueError:
        window = 90
    return services.component_impact(component_id, min(max(window, 7), 365))


@api
def suppliers(request):
    return services.list_suppliers()


@api
def supplier_detail(request, supplier_id: str):
    return services.supplier_detail(supplier_id)


@api
def trace(request):
    supplier_id = request.GET.get("supplier_id", "").strip()
    product_id = request.GET.get("product_id", "").strip()
    if not supplier_id or not product_id:
        return JsonResponse(
            {"error": "supplier_id and product_id query parameters are required"},
            status=400,
        )
    return services.trace(supplier_id, product_id)


def spa_index(request):
    """Serve the built React app; friendly hint if it hasn't been built yet."""
    index = settings.FRONTEND_DIST / "index.html"
    if index.exists():
        return FileResponse(open(index, "rb"), content_type="text/html")
    return HttpResponse(
        "<h1>ChainSight API is running</h1>"
        "<p>The React frontend has not been built. During development run "
        "<code>npm run dev</code> in <code>frontend/</code> and open "
        "<a href='http://localhost:5173'>http://localhost:5173</a>; for "
        "production run <code>npm run build</code>.</p>",
        content_type="text/html",
    )

from django.urls import path

from . import views

urlpatterns = [
    path("health", views.health),
    path("dashboard", views.dashboard),
    path("products", views.products),
    path("products/<str:product_id>", views.product_detail),
    path("components", views.components),
    path("components/<str:component_id>/impact", views.component_impact),
    path("suppliers", views.suppliers),
    path("suppliers/<str:supplier_id>", views.supplier_detail),
    path("trace", views.trace),
]

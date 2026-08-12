from django.urls import include, path, re_path

from api.views import spa_index

urlpatterns = [
    path("api/", include("api.urls")),
    # Anything that is not /api/... is a client-side route: serve the built
    # React app's index.html and let React Router take over.
    re_path(r"^(?!api/).*$", spa_index),
]

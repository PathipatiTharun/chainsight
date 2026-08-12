"""
Django settings for ChainSight.

Django is used purely as the HTTP/API layer. The only datastore is CognoDB
(a Neo4j-compatible graph database) reached over Bolt — there is no
relational database and no Django ORM usage, hence DATABASES = {}.
"""
import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent  # backend/
REPO_ROOT = BASE_DIR.parent

# Local development secrets live in backend/.env (git-ignored).
load_dotenv(BASE_DIR / ".env")


def env_bool(name: str, default: bool) -> bool:
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


def env_list(name: str, default: str) -> list[str]:
    return [item.strip() for item in os.getenv(name, default).split(",") if item.strip()]


SECRET_KEY = os.getenv(
    "DJANGO_SECRET_KEY",
    "dev-only-insecure-key-set-DJANGO_SECRET_KEY-in-production",
)
DEBUG = env_bool("DJANGO_DEBUG", True)
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "*")

INSTALLED_APPS = [
    "corsheaders",
    "api",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.middleware.common.CommonMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

# No relational database — CognoDB is the single source of truth.
DATABASES: dict = {}

# ---------------------------------------------------------------------------
# CognoDB connection (never hardcode credentials; see backend/.env.example)
# ---------------------------------------------------------------------------
NEO4J_URI = os.getenv("NEO4J_URI", "")
NEO4J_USERNAME = os.getenv("NEO4J_USERNAME", "cognodb")
NEO4J_PASSWORD = os.getenv("NEO4J_PASSWORD", "")
NEO4J_DATABASE = os.getenv("NEO4J_DATABASE") or None  # None = server default

# ---------------------------------------------------------------------------
# Static files: in production WhiteNoise serves the built React app
# (frontend/dist) from the site root, so one process hosts API + UI.
# ---------------------------------------------------------------------------
STATIC_URL = "/static/"
FRONTEND_DIST = REPO_ROOT / "frontend" / "dist"
WHITENOISE_ROOT = FRONTEND_DIST  # harmless if the build doesn't exist yet
WHITENOISE_INDEX_FILE = True
WHITENOISE_AUTOREFRESH = DEBUG

# During development the Vite dev server (port 5173) proxies /api, but CORS
# is enabled as well so the frontend can also call Django directly.
CORS_ALLOWED_ORIGINS = env_list(
    "CORS_ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173",
)

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
USE_TZ = True

"""Constants for the SoMaS integration."""

from __future__ import annotations

import json
from pathlib import Path

DOMAIN = "somas"

# Read the version once so card URLs carry it and browsers fetch the new card after an update.
_MANIFEST = Path(__file__).parent / "manifest.json"
try:
    VERSION = json.loads(_MANIFEST.read_text(encoding="utf-8")).get("version", "0")
except (OSError, ValueError):  # pragma: no cover - a broken manifest is reported elsewhere
    VERSION = "0"

# Where the built app and the dashboard card are served from. The app is the folder "app" inside
# the integration's "frontend" folder; the card is the single file next to it.
STATIC_URL = "/somas_static"
CARD_SCRIPT = "somas-card.js"
CARD_PATH = f"{STATIC_URL}/{CARD_SCRIPT}"
CARD_URL = f"{CARD_PATH}?v={VERSION}"

# The sidebar panel an earlier version of this integration registered; removed on setup.
OLD_PANEL_URL_PATH = "somas"

DEFAULT_TITLE = "SoMaS"
DEFAULT_LAYOUT = "full"

CONF_FOLLOW_THEME = "follow_theme"
CONF_ACCENT = "accent"
CONF_RADIUS = "radius"
CONF_LAYOUT = "layout"

# A radius of -1 means "use the corner shape of the Home Assistant theme".
RADIUS_FOLLOW = -1
RADIUS_MIN = 0
RADIUS_MAX = 40

LAYOUTS = ["full", "frame"]

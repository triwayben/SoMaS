"""Constants for the SoMaS integration."""

DOMAIN = "somas"

# Where the sidebar panel lives and where its frontend module is served from.
PANEL_URL_PATH = "somas"
STATIC_URL = "/somas_static"
FRONTEND_SCRIPT = "somas-panel.js"

DEFAULT_TITLE = "SoMaS"
DEFAULT_ICON = "mdi:speaker-wireless"
DEFAULT_LAYOUT = "full"

CONF_URL = "url"
CONF_TITLE = "title"
CONF_ICON = "icon"
CONF_FOLLOW_THEME = "follow_theme"
CONF_ACCENT = "accent"
CONF_RADIUS = "radius"
CONF_LAYOUT = "layout"

# A radius of -1 means "use the corner shape of the Home Assistant theme".
RADIUS_FOLLOW = -1
RADIUS_MIN = 0
RADIUS_MAX = 40

LAYOUTS = ["full", "frame"]

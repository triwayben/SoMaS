"""Constants for the SoMaS integration."""

DOMAIN = "somas"

# Where the built app and the dashboard card are served from. The app is the folder "app" inside
# the integration's "frontend" folder; the card is the single file next to it.
STATIC_URL = "/somas_static"
CARD_SCRIPT = "somas-card.js"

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

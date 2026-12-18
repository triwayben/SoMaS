"""The SoMaS integration: serves the SoMaS music app and its Home Assistant dashboard card."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import voluptuous as vol

from homeassistant.components import frontend, websocket_api
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from .const import (
    CARD_SCRIPT,
    CONF_ACCENT,
    CONF_FOLLOW_THEME,
    CONF_LAYOUT,
    CONF_RADIUS,
    DEFAULT_LAYOUT,
    DOMAIN,
    OLD_PANEL_URL_PATH,
    RADIUS_FOLLOW,
    STATIC_URL,
)

try:  # Home Assistant 2024.7 and later serve static folders through a list of configs.
    from homeassistant.components.http import StaticPathConfig
except ImportError:  # pragma: no cover - older Home Assistant
    StaticPathConfig = None  # type: ignore[assignment]

_LOGGER = logging.getLogger(__name__)

_FRONTEND_DIR = Path(__file__).parent / "frontend"
_STATIC_KEY = f"{DOMAIN}_static_registered"
_CARD_KEY = f"{DOMAIN}_card_registered"
_WS_KEY = f"{DOMAIN}_ws_registered"


def _merged(entry: ConfigEntry) -> dict[str, Any]:
    """Data from the first setup, overlaid with whatever the options hold now."""
    return {**entry.data, **entry.options}


def _options_dict(entry: ConfigEntry | None) -> dict[str, Any]:
    values = _merged(entry) if entry is not None else {}
    return {
        CONF_FOLLOW_THEME: values.get(CONF_FOLLOW_THEME, True),
        CONF_ACCENT: values.get(CONF_ACCENT) or "",
        CONF_RADIUS: values.get(CONF_RADIUS, RADIUS_FOLLOW),
        CONF_LAYOUT: values.get(CONF_LAYOUT, DEFAULT_LAYOUT),
    }


async def _async_register_static(hass: HomeAssistant) -> None:
    if hass.data.get(_STATIC_KEY):
        return
    if StaticPathConfig is not None:
        await hass.http.async_register_static_paths(
            [StaticPathConfig(STATIC_URL, str(_FRONTEND_DIR), False)]
        )
    else:  # pragma: no cover - older Home Assistant
        hass.http.register_static_path(STATIC_URL, str(_FRONTEND_DIR), False)
    hass.data[_STATIC_KEY] = True


def _register_card(hass: HomeAssistant) -> None:
    """Load the dashboard card script on every Home Assistant page, once."""
    if hass.data.get(_CARD_KEY):
        return
    frontend.add_extra_js_url(hass, f"{STATIC_URL}/{CARD_SCRIPT}")
    hass.data[_CARD_KEY] = True


def _remove_old_panel(hass: HomeAssistant) -> None:
    """Drop the sidebar panel that earlier versions registered; the app is a card now."""
    remove = getattr(frontend, "async_remove_panel", None)
    if remove is None:
        return
    try:
        remove(hass, OLD_PANEL_URL_PATH)
    except Exception:  # noqa: BLE001 - removing a panel that is not there is fine
        _LOGGER.debug("No SoMaS panel to remove")


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/config"})
@websocket_api.async_response
async def _async_ws_config(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Hand the card the panel options, for a signed-in Home Assistant user."""
    entries = hass.config_entries.async_entries(DOMAIN)
    connection.send_result(msg["id"], _options_dict(entries[0] if entries else None))


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Serve the app and the card, and clear the old sidebar panel."""
    await _async_register_static(hass)
    _register_card(hass)
    _remove_old_panel(hass)

    if not hass.data.get(_WS_KEY):
        websocket_api.async_register_command(hass, _async_ws_config)
        hass.data[_WS_KEY] = True

    entry.async_on_unload(entry.add_update_listener(_async_options_updated))
    return True


async def _async_options_updated(hass: HomeAssistant, entry: ConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    return True

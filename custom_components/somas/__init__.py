"""The SoMaS integration: puts the SoMaS music app in the Home Assistant sidebar."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

from homeassistant.components import frontend, panel_custom
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from .const import (
    CONF_ACCENT,
    CONF_FOLLOW_THEME,
    CONF_ICON,
    CONF_LAYOUT,
    CONF_RADIUS,
    CONF_TITLE,
    CONF_URL,
    DEFAULT_ICON,
    DEFAULT_LAYOUT,
    DEFAULT_TITLE,
    DOMAIN,
    FRONTEND_SCRIPT,
    PANEL_URL_PATH,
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


def _merged(entry: ConfigEntry) -> dict[str, Any]:
    """Data from the first setup, overlaid with whatever the options hold now."""
    return {**entry.data, **entry.options}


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


def _remove_panel(hass: HomeAssistant) -> None:
    remove = getattr(panel_custom, "async_remove_panel", None) or frontend.async_remove_panel
    try:
        remove(hass, PANEL_URL_PATH)
    except Exception:  # noqa: BLE001 - removing a panel that is not there is fine
        _LOGGER.debug("No SoMaS panel to remove")


def _panel_config(entry: ConfigEntry) -> dict[str, Any]:
    values = _merged(entry)
    return {
        CONF_URL: values[CONF_URL],
        CONF_FOLLOW_THEME: values.get(CONF_FOLLOW_THEME, True),
        CONF_ACCENT: values.get(CONF_ACCENT) or "",
        CONF_RADIUS: values.get(CONF_RADIUS, RADIUS_FOLLOW),
        CONF_LAYOUT: values.get(CONF_LAYOUT, DEFAULT_LAYOUT),
    }


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Register the static frontend and the sidebar panel for this entry."""
    await _async_register_static(hass)
    values = _merged(entry)

    # Reloading the entry after an options change registers the panel again, so clear the old
    # one first; its title, icon and config come from these arguments at registration time.
    _remove_panel(hass)

    await panel_custom.async_register_panel(
        hass,
        webcomponent_name="somas-panel",
        frontend_url_path=PANEL_URL_PATH,
        module_url=f"{STATIC_URL}/{FRONTEND_SCRIPT}",
        sidebar_title=values.get(CONF_TITLE) or DEFAULT_TITLE,
        sidebar_icon=values.get(CONF_ICON) or DEFAULT_ICON,
        config=_panel_config(entry),
        require_admin=False,
        embed_iframe=False,
        trust_external=False,
    )

    entry.async_on_unload(entry.add_update_listener(_async_options_updated))
    return True


async def _async_options_updated(hass: HomeAssistant, entry: ConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    _remove_panel(hass)
    return True

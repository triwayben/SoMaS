"""The SoMaS integration: serves the SoMaS music app and its Home Assistant dashboard card."""

from __future__ import annotations

import inspect
import logging
from datetime import timedelta
from pathlib import Path
from typing import Any

import voluptuous as vol

from homeassistant.components import frontend, websocket_api
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.event import async_call_later

from .const import (
    CARD_PATH,
    CARD_URL,
    CONF_ACCENT,
    CONF_FOLLOW_THEME,
    CONF_LAYOUT,
    CONF_RADIUS,
    DEFAULT_LAYOUT,
    DOMAIN,
    OLD_PANEL_URL_PATH,
    RADIUS_FOLLOW,
    STATIC_URL,
    VERSION,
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
_RESOURCE_KEY = f"{DOMAIN}_resource_task"
_RETRY_LIMIT = 30
_RETRY_DELAY = timedelta(seconds=2)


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
        "version": VERSION,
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
    """Load the card script on every Home Assistant page, once.

    This is the fallback for dashboards that do not use stored Lovelace resources (YAML mode).
    The card is also added to the Lovelace resources below, where the dashboard waits for it.
    """
    if hass.data.get(_CARD_KEY):
        return
    frontend.add_extra_js_url(hass, CARD_URL)
    hass.data[_CARD_KEY] = True


async def _async_register_resource(hass: HomeAssistant, attempt: int = 0) -> None:
    """Add the card to the stored Lovelace resources, so dashboards load it before they render.

    Lovelace may not be set up yet, or its resources may still be loading from disk, when this
    integration sets up. Retry for a minute, then give up; the extra module URL still works.
    """
    lovelace = hass.data.get("lovelace")
    resources = getattr(lovelace, "resources", None) if lovelace is not None else None

    if lovelace is None or resources is None:
        _retry_resource(hass, attempt)
        return

    mode = getattr(lovelace, "resource_mode", None) or getattr(lovelace, "mode", "storage")
    if mode != "storage":
        return

    try:
        if not getattr(resources, "loaded", False):
            loader = getattr(resources, "async_load", None)
            if loader is not None:
                await loader()
        if not getattr(resources, "loaded", False):
            _retry_resource(hass, attempt)
            return

        existing = next(
            (
                item
                for item in resources.async_items()
                if str(item.get("url", "")).split("?")[0] == CARD_PATH
            ),
            None,
        )
        wanted = {"res_type": "module", "url": CARD_URL}
        if existing is None:
            await resources.async_create_item(wanted)
        elif existing.get("url") != CARD_URL or existing.get("res_type") != "module":
            await resources.async_update_item(existing["id"], wanted)
    except Exception:  # noqa: BLE001 - never block the integration over a resource entry
        _LOGGER.debug("Could not add the SoMaS resource to Lovelace", exc_info=True)


def _retry_resource(hass: HomeAssistant, attempt: int) -> None:
    if attempt >= _RETRY_LIMIT:
        _LOGGER.debug("Lovelace resources were not ready; using the extra module URL only")
        return

    @callback
    def _later(_now: Any) -> None:
        hass.async_create_task(_async_register_resource(hass, attempt + 1))

    async_call_later(hass, _RETRY_DELAY, _later)


@callback
def _start_resource_task(hass: HomeAssistant) -> None:
    if hass.data.get(_RESOURCE_KEY):
        return
    hass.data[_RESOURCE_KEY] = True
    hass.async_create_task(_async_register_resource(hass))


async def _async_remove_resource(hass: HomeAssistant) -> None:
    """Remove the stored Lovelace resource when the integration is removed."""
    lovelace = hass.data.get("lovelace")
    resources = getattr(lovelace, "resources", None) if lovelace is not None else None
    if resources is None:
        return
    mode = getattr(lovelace, "resource_mode", None) or getattr(lovelace, "mode", "storage")
    if mode != "storage":
        return
    try:
        if not getattr(resources, "loaded", False):
            loader = getattr(resources, "async_load", None)
            if loader is not None:
                await loader()
        for item in list(resources.async_items()):
            if str(item.get("url", "")).split("?")[0] == CARD_PATH:
                await resources.async_delete_item(item["id"])
    except Exception:  # noqa: BLE001 - removing a missing resource is fine
        _LOGGER.debug("Could not remove the SoMaS Lovelace resource", exc_info=True)


async def _async_remove_old_panel(hass: HomeAssistant) -> None:
    """Drop the sidebar panel that earlier versions registered; the app is a card now."""
    remove = getattr(frontend, "async_remove_panel", None)
    if remove is None:
        return
    try:
        result = remove(hass, OLD_PANEL_URL_PATH)
        if inspect.isawaitable(result):
            await result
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


MA_SERVER_KEY = "ma_server"
MA_TOKEN_KEY = "ma_token"


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/ma_credentials"})
@websocket_api.async_response
async def _async_ws_ma_credentials(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Share the Music Assistant server the card's browser last signed in to, or the one Home
    Assistant's own Music Assistant integration uses.

    A dashboard card is already behind a signed-in Home Assistant user. Reusing the saved
    address and token lets the card open straight into the app on any browser, instead of
    asking for a second sign-in to Music Assistant.
    """
    for entry in hass.config_entries.async_entries(DOMAIN):
        values = {**entry.data, **entry.options}
        server = str(values.get(MA_SERVER_KEY) or "").strip()
        token = str(values.get(MA_TOKEN_KEY) or "").strip()
        if server and token:
            connection.send_result(msg["id"], {"server": server, "token": token})
            return
    for domain in ("music_assistant", "mass"):
        for entry in hass.config_entries.async_entries(domain):
            values = {**entry.data, **entry.options}
            server = str(values.get("url") or values.get("host") or "").strip()
            token = str(values.get("token") or "").strip()
            if server and token:
                connection.send_result(msg["id"], {"server": server, "token": token})
                return
    connection.send_result(msg["id"], None)


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/ma_credentials/save",
        vol.Required("server"): str,
        vol.Required("token"): str,
    }
)
@websocket_api.async_response
async def _async_ws_save_ma_credentials(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Remember the Music Assistant sign-in a dashboard card just made.

    The first browser that signs in through the card (or an existing one whose session was
    restored) shares its server and token with the SoMaS integration, so later visits and other
    browsers on the same Home Assistant open the card already connected.
    """
    entries = hass.config_entries.async_entries(DOMAIN)
    if not entries:
        connection.send_error(msg["id"], "not_found", "SoMaS is not set up")
        return
    server = str(msg["server"]).strip()
    token = str(msg["token"]).strip()
    if not server or not token:
        connection.send_error(msg["id"], "invalid_format", "Server and token are required")
        return
    entry = entries[0]
    if entry.data.get(MA_SERVER_KEY) != server or entry.data.get(MA_TOKEN_KEY) != token:
        hass.config_entries.async_update_entry(
            entry,
            data={**entry.data, MA_SERVER_KEY: server, MA_TOKEN_KEY: token},
        )
    connection.send_result(msg["id"], {"saved": True})


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Serve the app and the card, and clear the old sidebar panel."""
    await _async_register_static(hass)
    _register_card(hass)
    _start_resource_task(hass)
    await _async_remove_old_panel(hass)

    if not hass.data.get(_WS_KEY):
        websocket_api.async_register_command(hass, _async_ws_config)
        websocket_api.async_register_command(hass, _async_ws_ma_credentials)
        websocket_api.async_register_command(hass, _async_ws_save_ma_credentials)
        hass.data[_WS_KEY] = True

    entry.async_on_unload(entry.add_update_listener(_async_options_updated))
    return True


async def _async_options_updated(hass: HomeAssistant, entry: ConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    return True


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Clean up the Lovelace resource when the user removes the integration."""
    await _async_remove_resource(hass)

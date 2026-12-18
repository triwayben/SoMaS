"""Config and options flow for the SoMaS integration."""

from __future__ import annotations

import logging
from typing import Any

import voluptuous as vol

from homeassistant import config_entries
from homeassistant.core import callback
from homeassistant.helpers.aiohttp_client import async_get_clientsession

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
    LAYOUTS,
    RADIUS_FOLLOW,
    RADIUS_MAX,
    RADIUS_MIN,
)

_LOGGER = logging.getLogger(__name__)


def normalise_url(value: str) -> str:
    """Accepts `nas:8080`, `http://nas:8080/` or `https://somas.example.com` alike."""
    url = value.strip().rstrip("/")
    if not url.startswith(("http://", "https://")):
        url = f"http://{url}"
    return url


async def _async_reachable(hass, url: str) -> bool:
    """True when something answers HTTP at the address (any status below 500)."""
    try:
        session = async_get_clientsession(hass)
        async with session.get(url, timeout=5) as response:
            return response.status < 500
    except Exception as err:  # noqa: BLE001 - any failure means "not reachable"
        _LOGGER.debug("SoMaS probe %s failed: %s", url, err)
        return False


class SomasConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """One step: the address of the SoMaS page and the name on the sidebar."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> config_entries.ConfigFlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            url = normalise_url(user_input[CONF_URL])
            title = (user_input.get(CONF_TITLE) or DEFAULT_TITLE).strip() or DEFAULT_TITLE
            if not await _async_reachable(self.hass, url):
                errors[CONF_URL] = "cannot_connect"
            else:
                await self.async_set_unique_id(url)
                self._abort_if_unique_id_configured()
                return self.async_create_entry(title=title, data={CONF_URL: url, CONF_TITLE: title})

        schema = vol.Schema(
            {
                vol.Required(CONF_URL, default=(user_input or {}).get(CONF_URL, "")): str,
                vol.Optional(
                    CONF_TITLE, default=(user_input or {}).get(CONF_TITLE, DEFAULT_TITLE)
                ): str,
            }
        )
        return self.async_show_form(step_id="user", data_schema=schema, errors=errors)

    @staticmethod
    @callback
    def async_get_options_flow(entry: config_entries.ConfigEntry) -> SomasOptionsFlow:
        return SomasOptionsFlow(entry)


class SomasOptionsFlow(config_entries.OptionsFlow):
    """Sidebar name and icon, how the panel takes the Home Assistant theme, and its shape."""

    def __init__(self, entry: config_entries.ConfigEntry) -> None:
        self._entry = entry

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> config_entries.OptionsFlowResult:
        if user_input is not None:
            # An empty accent field means "follow the Home Assistant theme".
            cleaned = dict(user_input)
            cleaned[CONF_ACCENT] = (cleaned.get(CONF_ACCENT) or "").strip()
            cleaned[CONF_ICON] = (cleaned.get(CONF_ICON) or "").strip() or DEFAULT_ICON
            cleaned[CONF_TITLE] = (cleaned.get(CONF_TITLE) or "").strip() or DEFAULT_TITLE
            return self.async_create_entry(title="", data=cleaned)

        current = {**_merged_entry(self._entry)}
        schema = vol.Schema(
            {
                vol.Optional(
                    CONF_TITLE, default=current.get(CONF_TITLE, DEFAULT_TITLE)
                ): str,
                vol.Optional(CONF_ICON, default=current.get(CONF_ICON, DEFAULT_ICON)): str,
                vol.Optional(
                    CONF_FOLLOW_THEME, default=current.get(CONF_FOLLOW_THEME, True)
                ): bool,
                vol.Optional(CONF_ACCENT, default=current.get(CONF_ACCENT, "")): str,
                vol.Optional(
                    CONF_RADIUS, default=current.get(CONF_RADIUS, RADIUS_FOLLOW)
                ): vol.All(vol.Coerce(int), vol.Range(min=RADIUS_MIN - 1, max=RADIUS_MAX)),
                vol.Optional(
                    CONF_LAYOUT, default=current.get(CONF_LAYOUT, DEFAULT_LAYOUT)
                ): vol.In(LAYOUTS),
            }
        )
        return self.async_show_form(step_id="init", data_schema=schema)


def _merged_entry(entry: config_entries.ConfigEntry) -> dict[str, Any]:
    return {**entry.data, **entry.options}

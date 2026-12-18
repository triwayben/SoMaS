"""Config and options flow for the SoMaS integration."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant import config_entries
from homeassistant.core import callback

from .const import (
    CONF_ACCENT,
    CONF_FOLLOW_THEME,
    CONF_LAYOUT,
    CONF_RADIUS,
    DEFAULT_LAYOUT,
    DEFAULT_TITLE,
    DOMAIN,
    LAYOUTS,
    RADIUS_FOLLOW,
    RADIUS_MAX,
    RADIUS_MIN,
)


class SomasConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """One confirmation step: the app and its card come with the integration."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> config_entries.ConfigFlowResult:
        # The app is served by this integration, so there is only ever one of it.
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()
        if self._async_current_entries():
            return self.async_abort(reason="already_configured")

        if user_input is not None:
            return self.async_create_entry(title=DEFAULT_TITLE, data={})

        return self.async_show_form(step_id="user", data_schema=vol.Schema({}))

    @staticmethod
    @callback
    def async_get_options_flow(entry: config_entries.ConfigEntry) -> SomasOptionsFlow:
        return SomasOptionsFlow(entry)


class SomasOptionsFlow(config_entries.OptionsFlow):
    """How the card takes the Home Assistant theme, and its corner shape and layout."""

    def __init__(self, entry: config_entries.ConfigEntry) -> None:
        self._entry = entry

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> config_entries.OptionsFlowResult:
        if user_input is not None:
            # An empty accent field means "follow the Home Assistant theme".
            cleaned = dict(user_input)
            cleaned[CONF_ACCENT] = (cleaned.get(CONF_ACCENT) or "").strip()
            return self.async_create_entry(title="", data=cleaned)

        current = {**self._entry.data, **self._entry.options}
        schema = vol.Schema(
            {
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

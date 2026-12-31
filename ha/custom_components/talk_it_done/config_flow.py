"""Set up Talk It Done: one secret, copied from the PC."""

import re
from typing import Any

import voluptuous as vol

from homeassistant.config_entries import SOURCE_RECONFIGURE, ConfigFlow, ConfigFlowResult
from homeassistant.helpers.selector import TextSelector, TextSelectorConfig, TextSelectorType

from .const import CONF_SECRET, DOMAIN

SCHEMA = vol.Schema({vol.Required(CONF_SECRET): TextSelector(TextSelectorConfig(type=TextSelectorType.PASSWORD))})


class TalkItDoneConfigFlow(ConfigFlow, domain=DOMAIN):
    """Ask for the secret."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Handle the first setup, and a changed secret."""
        errors: dict[str, str] = {}
        if user_input is not None:
            secret = user_input[CONF_SECRET].strip().lower()
            if re.fullmatch(r"[0-9a-f]{64}", secret):
                if self.source == SOURCE_RECONFIGURE:
                    return self.async_update_reload_and_abort(self._get_reconfigure_entry(), data={CONF_SECRET: secret})
                return self.async_create_entry(title="Talk It Done", data={CONF_SECRET: secret})
            errors[CONF_SECRET] = "bad_secret"
        return self.async_show_form(step_id="user", data_schema=SCHEMA, errors=errors)

    async def async_step_reconfigure(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Replace the secret."""
        return await self.async_step_user(user_input)

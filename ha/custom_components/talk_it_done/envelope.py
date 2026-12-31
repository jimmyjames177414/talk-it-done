"""Signed messages. service/src/envelope.mjs on the PC is the other end; keep the two the same."""

import hashlib
import hmac
import json
from typing import Any


def _mac(secret: str, topic: str, text: str) -> str:
    return hmac.new(secret.encode(), f"{topic}\n{text}".encode(), hashlib.sha256).hexdigest()


def seal(secret: str, topic: str, body: dict[str, Any]) -> str:
    """Sign a message for one topic."""
    text = json.dumps(body, ensure_ascii=False, separators=(",", ":"))
    return json.dumps({"b": text, "s": _mac(secret, topic, text)}, ensure_ascii=False)


def unseal(secret: str, topic: str, payload: str) -> dict[str, Any] | None:
    """Return the message, or None when it was not signed with this secret for this topic."""
    try:
        outer = json.loads(payload)
        text, mac = outer["b"], outer["s"]
        if not hmac.compare_digest(_mac(secret, topic, text).encode(), str(mac).encode()):
            return None
        body = json.loads(text)
    except (ValueError, TypeError, KeyError, AttributeError):
        return None
    return body if isinstance(body, dict) else None

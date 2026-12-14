"""Process-local Gemini credential health and bounded request failover."""

import logging
import math
import os
import re
import threading
import time
from email.utils import parsedate_to_datetime

logger = logging.getLogger(__name__)


class GeminiUnavailable(RuntimeError):
    """Safe, user-facing reason for returning deterministic explanations."""


def configured_keys():
    numbered = sorted(
        (int(name.rsplit("_", 1)[1]), name)
        for name in os.environ
        if re.fullmatch(r"GEMINI_API_KEY_[0-9]+", name)
    )
    names = [name for _, name in numbered] + ["GEMINI_API_KEY", "GOOGLE_API_KEY"]
    return tuple(dict.fromkeys(key for name in names if (key := os.getenv(name, "").strip())))


def _retry_delay(error):
    headers = getattr(getattr(error, "response", None), "headers", {})
    value = headers.get("Retry-After") or headers.get("retry-after")
    if value is not None:
        try:
            seconds = float(value)
        except (ValueError, TypeError):
            try:
                seconds = parsedate_to_datetime(value).timestamp() - time.time()
            except (ValueError, TypeError, OverflowError):
                seconds = None
        if seconds is not None and math.isfinite(seconds):
            return max(0, seconds)
    details = getattr(error, "details", {})
    if isinstance(details, dict):
        details = details.get("error", details)
    if isinstance(details, dict) and isinstance(details.get("details"), list):
        for item in details["details"]:
            if isinstance(item, dict):
                delay = re.fullmatch(r"(\d+(?:\.\d+)?)s", str(item.get("retryDelay", "")))
                if delay:
                    return float(delay[1])
    return None


def _classify(error):
    """LangChain wraps Google APIError with the provider error as its cause."""
    while error is not None:
        code = getattr(error, "code", None) or getattr(error, "status_code", None)
        status = getattr(error, "status", "")
        message = str(error).lower()
        if type(error).__name__ == "GoogleContextOverflowError":
            return "other", None
        if code == 429 or status == "RESOURCE_EXHAUSTED":
            return "quota", _retry_delay(error)
        if code == 401 or (code in (400, 403) and any(
            marker in message for marker in (
                "api_key_invalid", "api_key_expired", "api key not valid",
                "api key expired", "api key was reported as leaked",
            )
        )):
            return "invalid", None
        if code in (500, 502, 503, 504):
            return "server", _retry_delay(error)
        error = error.__cause__
    return "other", None


class GeminiKeyManager:
    def __init__(self, keys):
        self.keys = keys
        self._ready_at = [0.0] * len(keys)
        self._lock = threading.Lock()

    def invoke(self, request):
        if not self.keys:
            raise GeminiUnavailable("Gemini API key is not configured.")
        attempted = set()
        server_retried = False
        while True:
            with self._lock:
                now = time.monotonic()
                index = next(
                    (i for i, ready in enumerate(self._ready_at) if i not in attempted and ready <= now),
                    None,
                )
                if index is None:
                    earliest = min(self._ready_at)
                    if math.isinf(earliest):
                        reason = "All configured Gemini credentials were rejected. Replace the invalid keys."
                    else:
                        seconds = max(1, math.ceil(earliest - now))
                        unit = "second" if seconds == 1 else "seconds"
                        reason = f"Gemini keys are exhausted. Try again in {seconds} {unit}."
                    logger.warning(reason)
                    raise GeminiUnavailable(reason)
            logger.info("Starting Gemini request with key %d", index + 1)
            try:
                result = request(self.keys[index])
            except Exception as exc:
                kind, delay = _classify(exc)
                if kind == "server":
                    if server_retried or (delay is not None and delay > 1):
                        raise
                    server_retried = True
                    time.sleep(0.5 if delay is None else delay)
                    continue
                if kind not in ("quota", "invalid"):
                    raise
                ready = math.inf if kind == "invalid" else time.monotonic() + (
                    60 if delay is None else delay
                )
                with self._lock:
                    self._ready_at[index] = max(self._ready_at[index], ready)
                logger.warning("Gemini key %d hit %s error; checking next key", index + 1, kind)
                attempted.add(index)
                continue
            if attempted or server_retried:
                logger.info("Gemini retry succeeded with key %d", index + 1)
            return result


_manager = None
_manager_lock = threading.Lock()


def get_key_manager():
    global _manager
    keys = configured_keys()
    with _manager_lock:
        if _manager is None or _manager.keys != keys:
            _manager = GeminiKeyManager(keys)
        return _manager


def invoke_structured(model_name, timeout, schema, messages):
    from langchain_google_genai import ChatGoogleGenerativeAI

    def request(key):
        model = ChatGoogleGenerativeAI(
            model=model_name, google_api_key=key, timeout=timeout, max_retries=1,
        )
        try:
            return model.with_structured_output(schema).invoke(messages)
        finally:
            model.client.close()

    return get_key_manager().invoke(request)

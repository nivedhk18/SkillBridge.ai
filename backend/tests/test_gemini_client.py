import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from unittest.mock import Mock, patch

from app.core.gemini_client import GeminiKeyManager, GeminiUnavailable, configured_keys


class ProviderError(Exception):
    def __init__(self, code, message="", retry_after=None):
        super().__init__(message)
        self.code = code
        self.response = SimpleNamespace(headers={"Retry-After": retry_after})


class GeminiFailoverTests(unittest.TestCase):
    def test_numbered_keys_sorted_and_deduplicated_with_legacy_aliases(self):
        env = {"GEMINI_API_KEY_12": " b ", "GEMINI_API_KEY_3": "a",
               "GEMINI_API_KEY_1": " ", "GOOGLE_API_KEY": "b", "GEMINI_API_KEY": "c"}
        with patch.dict("os.environ", env, clear=True):
            self.assertEqual(configured_keys(), ("a", "b", "c"))

    def test_success_on_first_second_or_third_key(self):
        for failures in range(3):
            with self.subTest(failures=failures):
                keys = ("first", "second", "third")
                request = Mock(side_effect=[ProviderError(429)] * failures + ["answer"])
                self.assertEqual(GeminiKeyManager(keys).invoke(request), "answer")
                self.assertEqual([c.args[0] for c in request.call_args_list], list(keys[:failures+1]))

    def test_cooldown_skips_keys_until_retry_after(self):
        pool = GeminiKeyManager(("a", "b"))
        request = Mock(side_effect=[ProviderError(429, retry_after="90"), ProviderError(429), "ok"])
        with patch("app.core.gemini_client.time.monotonic", return_value=100) as clock:
            with self.assertRaisesRegex(GeminiUnavailable, "60 seconds"):
                pool.invoke(request)
            clock.return_value = 159
            with self.assertRaisesRegex(GeminiUnavailable, "1 seconds?"):
                pool.invoke(request)
            self.assertEqual(request.call_count, 2)
            clock.return_value = 160
            self.assertEqual(pool.invoke(request), "ok")
            self.assertEqual(request.call_args.args, ("b",))

    def test_real_langchain_replays_identical_structured_request(self):
        from google.genai import errors, types
        from langchain_core.messages import HumanMessage
        from pydantic import BaseModel
        from app.core.gemini_client import invoke_structured

        class Answer(BaseModel):
            summary: str

        limited = errors.ClientError(429, {"error": {"status": "RESOURCE_EXHAUSTED"}})
        response = types.GenerateContentResponse(
            candidates=[types.Candidate(content=types.Content(
                role="model", parts=[types.Part(text='{"summary":"done"}')]
            ))]
        )
        keys = {"GEMINI_API_KEY_1": "first-test", "GEMINI_API_KEY_2": "second-test"}
        with patch.dict("os.environ", keys, clear=True), patch(
            "google.genai.models.Models.generate_content", side_effect=[limited, response]
        ) as generate:
            answer = invoke_structured("gemini-2.5-flash", 30, Answer, [HumanMessage("Explain")])
        self.assertEqual(answer.summary, "done")
        self.assertEqual(generate.call_count, 2)
        self.assertEqual(*generate.call_args_list)

    def test_wrapped_resource_exhausted(self):
        err = ProviderError(None)
        err.status = "RESOURCE_EXHAUSTED"
        wrapped = RuntimeError("provider failure")
        wrapped.__cause__ = err
        request = Mock(side_effect=[wrapped, "ok"])
        self.assertEqual(GeminiKeyManager(("a", "b")).invoke(request), "ok")

    def test_invalid_key_disabled_across_requests(self):
        pool = GeminiKeyManager(("a", "b"))
        request = Mock(side_effect=[ProviderError(400, "API_KEY_INVALID"), "ok", ProviderError(401)])
        self.assertEqual(pool.invoke(request), "ok")
        with self.assertRaisesRegex(GeminiUnavailable, "credentials were rejected"):
            pool.invoke(request)
        with self.assertRaises(GeminiUnavailable):
            pool.invoke(request)
        self.assertEqual([c.args[0] for c in request.call_args_list], ["a", "b", "b"])

    def test_model_and_request_errors_propagate(self):
        for code in (400, 403, 404):
            request = Mock(side_effect=ProviderError(code, "model error"))
            with self.assertRaises(ProviderError):
                GeminiKeyManager(("a", "b")).invoke(request)
            request.assert_called_once_with("a")

    @patch("app.core.gemini_client.time.sleep")
    def test_server_retry_bounded_and_does_not_rotate(self, sleep):
        for code in (500, 502, 503, 504):
            request = Mock(side_effect=ProviderError(code))
            with self.assertRaises(ProviderError):
                GeminiKeyManager(("a", "b")).invoke(request)
            self.assertEqual([c.args[0] for c in request.call_args_list], ["a", "a"])
        request = Mock(side_effect=ProviderError(503, retry_after="120"))
        with self.assertRaises(ProviderError):
            GeminiKeyManager(("a", "b")).invoke(request)
        request.assert_called_once_with("a")

    def test_concurrent_requests_skip_exhausted_key_while_retry_in_flight(self):
        pool = GeminiKeyManager(("a", "b"))
        in_flight = threading.Event()
        release = threading.Event()

        def request(key):
            if key == "a":
                raise ProviderError(429)
            in_flight.set()
            self.assertTrue(release.wait(5))
            return key

        with ThreadPoolExecutor(max_workers=2) as executor:
            first = executor.submit(pool.invoke, request)
            try:
                self.assertTrue(in_flight.wait(5))
                self.assertEqual(executor.submit(pool.invoke, str).result(timeout=2), "b")
            finally:
                release.set()
            self.assertEqual(first.result(), "b")

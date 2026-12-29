import json
import threading
import unittest
import urllib.error
import urllib.request

from shop_memory.memory import LocalMemory, MekoMemory
from shop_memory.web import create_server


class WebFrontendTests(unittest.TestCase):
    def setUp(self):
        self.server = create_server(host="127.0.0.1", port=0, memory=LocalMemory())
        self.host, self.port = self.server.server_address[:2]
        self.base_url = f"http://{self.host}:{self.port}"
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=5)

    def _request(self, path, method="GET", payload=None):
        data = None
        headers = {}
        if payload is not None:
            data = json.dumps(payload).encode("utf-8")
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(f"{self.base_url}{path}", data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                return resp.status, resp.headers.get("Content-Type", ""), resp.read().decode("utf-8")
        except urllib.error.HTTPError as err:
            with err:
                return err.code, err.headers.get("Content-Type", ""), err.read().decode("utf-8")

    def test_serves_html_css_and_js_without_purple_blue_gradients(self):
        status, ctype, html = self._request("/")
        self.assertEqual(status, 200)
        self.assertIn("text/html", ctype)
        self.assertIn("Shop Memory", html)
        self.assertIn("Preview guide (static)", html)
        self.assertIn("no fake trace is preloaded", html)
        self.assertIn("Missing env vars", html)
        self.assertIn('href="/static/styles.css"', html)
        self.assertIn('src="/static/app.js"', html)

        status, ctype, css = self._request("/static/styles.css")
        self.assertEqual(status, 200)
        self.assertIn("text/css", ctype)
        self.assertIn("prefers-reduced-motion", css)
        # Ensure warm paper editorial palette with zero gradients or purple/blue/teal slop
        css_low = css.lower()
        html_low = html.lower()
        for forbidden in ("purple", "indigo", "violet", "blue", "linear-gradient", "radial-gradient", "conic-gradient", "#1b4d3e"):
            self.assertNotIn(forbidden, css_low, f"Forbidden CSS token found: {forbidden}")
            self.assertNotIn(forbidden, html_low, f"Forbidden HTML token found: {forbidden}")

        status, ctype, js = self._request("/static/app.js")
        self.assertEqual(status, 200)
        self.assertIn("javascript", ctype)
        self.assertIn("/api/state", js)
        self.assertIn("AbortController", js)
        self.assertIn("local ${op.op}", js)
        self.assertIn("Local memory", js)

    def test_health_and_initial_empty_state(self):
        status, _, raw = self._request("/api/health")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(raw), {"ok": True, "backend": "local"})

        status, _, raw = self._request("/api/state")
        self.assertEqual(status, 200)
        data = json.loads(raw)
        self.assertEqual(data["backend"], "local")
        self.assertIn("local memory", data["status"])
        self.assertIn("not connected", data["status"])
        self.assertIsInstance(data["missing_env"], list)
        self.assertTrue(data["resettable"])
        self.assertEqual(data["records"], [])
        self.assertEqual(data["trace"], [])
        self.assertEqual(data["summary"]["total_records"], 0)

    def test_demo_endpoint_runs_ravi_story(self):
        status, _, raw = self._request("/api/demo", method="POST", payload={})
        self.assertEqual(status, 200)
        data = json.loads(raw)
        self.assertEqual(data["result"]["bill"]["total"], 300)
        self.assertEqual(data["result"]["bill"]["due"], 200)
        self.assertEqual(data["result"]["corrected_pay_day"], "Friday")
        self.assertTrue(data["result"]["stock"]["low"])
        self.assertFalse(data["result"]["thursday_reminder"]["sent"])
        self.assertTrue(data["result"]["friday_reminder"]["sent"])

        records = data["state"]["records"]
        self.assertEqual(len(records), 6)
        self.assertEqual(data["state"]["summary"]["by_agent"]["bill_agent"], 3)
        self.assertEqual(data["state"]["summary"]["by_agent"]["stock_agent"], 1)
        self.assertEqual(data["state"]["summary"]["by_agent"]["reminder_agent"], 2)
        self.assertEqual(data["state"]["summary"]["customers"][0]["pay_day"], "Friday")
        self.assertTrue(data["state"]["summary"]["customers"][0]["corrected"])

        trace = data["state"]["trace"]
        self.assertGreaterEqual(len(trace), 10)
        self.assertTrue(all(op["backend"] == "local" for op in trace))
        stock_read = next(op for op in trace if op["op"] == "recall" and op["agent"] == "stock_agent")
        self.assertEqual(stock_read["mcp_tool"], "memory_search")
        self.assertIn("bill_agent", stock_read["source_agents"])
        rem_read = next(op for op in trace if op["op"] == "recall" and op["agent"] == "reminder_agent")
        self.assertIn("bill_agent", rem_read["source_agents"])
        self.assertIn(3, rem_read["matched_seqs"])

    def test_agent_endpoints_and_search_and_reset(self):
        status, _, raw = self._request(
            "/api/bill",
            method="POST",
            payload={
                "customer": "Priya",
                "item": "milk",
                "qty": 2,
                "price_each": 30,
                "paid": 10,
                "pay_day": "Monday",
                "delivery": "morning",
            },
        )
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(raw)["result"]["due"], 50)

        status, _, raw = self._request(
            "/api/correction",
            method="POST",
            payload={"customer": "Priya", "new_day": "Tuesday"},
        )
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(raw)["result"]["pay_day"], "Tuesday")

        status, _, raw = self._request(
            "/api/stock",
            method="POST",
            payload={"item": "milk", "stock_left": 4, "low_at": 5},
        )
        self.assertEqual(status, 200)
        self.assertTrue(json.loads(raw)["result"]["low"])

        status, _, raw = self._request(
            "/api/remind",
            method="POST",
            payload={"customer": "Priya", "today": "Monday"},
        )
        self.assertEqual(status, 200)
        self.assertFalse(json.loads(raw)["result"]["sent"])

        status, _, raw = self._request("/api/search?q=Priya")
        self.assertEqual(status, 200)
        search_payload = json.loads(raw)
        results = search_payload["results"]
        self.assertGreaterEqual(len(results), 3)
        self.assertEqual(search_payload["op"]["agent"], "ui_search")
        self.assertEqual(search_payload["op"]["mcp_tool"], "memory_search")
        self.assertTrue(any(op["agent"] == "ui_search" for op in search_payload["trace"]))

        status, _, raw = self._request("/api/reset", method="POST", payload={})
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(raw)["state"]["records"], [])

    def test_validation_errors_return_400(self):
        cases = [
            ("/api/bill", {"customer": "", "item": "rice", "qty": 1, "price_each": 10, "paid": 0, "pay_day": "Friday", "delivery": "evening"}),
            ("/api/bill", {"customer": "Ravi Kumar", "item": "rice", "qty": 1, "price_each": 10, "paid": 0, "pay_day": "Friday", "delivery": "evening"}),
            ("/api/bill", {"customer": "Ravi", "item": "basmati rice", "qty": 1, "price_each": 10, "paid": 0, "pay_day": "Friday", "delivery": "evening"}),
            ("/api/bill", {"customer": "Ravi", "item": "rice", "qty": 2, "price_each": 10, "paid": 50, "pay_day": "Friday", "delivery": "evening"}),
            ("/api/bill", {"customer": "Ravi=1", "item": "rice", "qty": 1, "price_each": 10, "paid": 0, "pay_day": "Friday", "delivery": "evening"}),
            ("/api/stock", {"item": "rice", "stock_left": -1}),
            ("/api/remind", {"customer": "Ravi", "today": ""}),
        ]
        for path, payload in cases:
            with self.subTest(path=path, payload=payload):
                status, _, raw = self._request(path, method="POST", payload=payload)
                self.assertEqual(status, 400)
                self.assertIn("error", json.loads(raw))

        # Invalid JSON body
        req = urllib.request.Request(
            f"{self.base_url}/api/bill",
            data=b"{bad-json",
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(req, timeout=5)
        with ctx.exception as err:
            self.assertEqual(err.code, 400)

    def test_static_path_traversal_blocked(self):
        status, _, _ = self._request("/static/../memory.py")
        self.assertIn(status, (403, 404))

    def test_search_validation_and_unknown_routes(self):
        status, _, raw = self._request("/api/search?q=")
        self.assertEqual(status, 400)
        self.assertIn("error", json.loads(raw))

        status, _, raw = self._request("/api/search?q=Ravi&limit=abc")
        self.assertEqual(status, 400)
        self.assertIn("error", json.loads(raw))

        status, _, raw = self._request("/api/does-not-exist")
        self.assertEqual(status, 404)
        self.assertIn("error", json.loads(raw))

        status, _, raw = self._request("/api/unknown-post", method="POST", payload={})
        self.assertEqual(status, 404)
        self.assertIn("error", json.loads(raw))

    def test_meko_mode_is_honest_and_refuses_reset(self):
        store = []
        meko = MekoMemory(api_key="stub-key", datapack_id="stub-pack")

        def fake_call(tool, args):
            if tool == "memory_add":
                store.append({"text": args["text"], "agent_id": args["agent_id"]})
                return {}
            if tool == "memory_search":
                return {"results": store}
            return {}

        meko._call_tool = fake_call
        server = create_server(host="127.0.0.1", port=0, memory=meko)
        host, port = server.server_address[:2]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with urllib.request.urlopen(f"http://{host}:{port}/api/state", timeout=5) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            self.assertEqual(data["backend"], "meko")
            self.assertEqual(data["missing_env"], [])
            self.assertFalse(data["resettable"])
            self.assertIn("Meko is set up", data["status"])

            req = urllib.request.Request(
                f"http://{host}:{port}/api/reset",
                data=b"{}",
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(req, timeout=5)
            with ctx.exception as err:
                self.assertEqual(err.code, 400)
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=5)

    def test_security_headers_and_csp_on_html_and_api(self):
        req = urllib.request.Request(f"{self.base_url}/")
        with urllib.request.urlopen(req, timeout=5) as resp:
            self.assertEqual(resp.status, 200)
            headers = {k.lower(): v for k, v in resp.headers.items()}
        self.assertEqual(headers.get("x-content-type-options"), "nosniff")
        self.assertEqual(headers.get("x-frame-options"), "DENY")
        self.assertEqual(headers.get("referrer-policy"), "no-referrer")
        self.assertIn("frame-ancestors 'none'", headers.get("content-security-policy", ""))
        self.assertIn("script-src 'self'", headers.get("content-security-policy", ""))
        self.assertEqual(headers.get("cross-origin-opener-policy"), "same-origin")
        self.assertEqual(headers.get("cross-origin-resource-policy"), "same-origin")
        self.assertNotEqual(headers.get("access-control-allow-origin"), "*")

        # HSTS emitted when behind HTTPS proxy
        req_https = urllib.request.Request(
            f"{self.base_url}/api/health",
            headers={"X-Forwarded-Proto": "https"},
        )
        with urllib.request.urlopen(req_https, timeout=5) as resp:
            self.assertIn("max-age=", resp.headers.get("Strict-Transport-Security", ""))

    def test_cross_origin_post_and_bad_content_type_rejected(self):
        # Cross-origin POST blocked with 403
        req = urllib.request.Request(
            f"{self.base_url}/api/demo",
            data=b"{}",
            headers={"Content-Type": "application/json", "Origin": "https://evil.example"},
            method="POST",
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(req, timeout=5)
        with ctx.exception as err:
            self.assertEqual(err.code, 403)

        # Cross-origin OPTIONS preflight blocked with 403
        opt = urllib.request.Request(
            f"{self.base_url}/api/demo",
            headers={"Origin": "https://evil.example"},
            method="OPTIONS",
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(opt, timeout=5)
        with ctx.exception as err:
            self.assertEqual(err.code, 403)

        # Non-JSON Content-Type rejected with 415
        bad_ct = urllib.request.Request(
            f"{self.base_url}/api/bill",
            data=b"customer=Ravi",
            headers={"Content-Type": "text/plain"},
            method="POST",
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(bad_ct, timeout=5)
        with ctx.exception as err:
            self.assertEqual(err.code, 415)

    def test_control_chars_and_oversized_search_rejected(self):
        status, _, _ = self._request(
            "/api/bill",
            method="POST",
            payload={
                "customer": "Ravi\nAdmin",
                "item": "rice",
                "qty": 1,
                "price_each": 10,
                "paid": 0,
                "pay_day": "Friday",
                "delivery": "evening",
            },
        )
        self.assertEqual(status, 400)

        long_q = "a" * 250
        status, _, _ = self._request(f"/api/search?q={long_q}")
        self.assertEqual(status, 400)

    def test_rate_limiting_returns_429_with_retry_after(self):
        server = create_server(
            host="127.0.0.1",
            port=0,
            memory=LocalMemory(),
            rate_limit_read=2,
            rate_limit_write=1,
        )
        host, port = server.server_address[:2]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with urllib.request.urlopen(f"http://{host}:{port}/api/state", timeout=5) as r:
                self.assertEqual(r.status, 200)
            with urllib.request.urlopen(f"http://{host}:{port}/api/state", timeout=5) as r:
                self.assertEqual(r.status, 200)
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(f"http://{host}:{port}/api/state", timeout=5)
            with ctx.exception as err:
                self.assertEqual(err.code, 429)
                self.assertTrue(err.headers.get("Retry-After"))
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=5)

    def test_upstream_error_does_not_leak_tokens_or_raw_reason(self):
        fake_token_like = "mko_tkn_" + "LeakCheckValue999"

        class BrokenMeko(MekoMemory):
            def _call_tool(self, tool, arguments):
                raise RuntimeError(f"upstream failed with Bearer {fake_token_like}")

        meko = BrokenMeko(api_key="stub-key", datapack_id="pack-1")
        server = create_server(host="127.0.0.1", port=0, memory=meko)
        host, port = server.server_address[:2]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(f"http://{host}:{port}/api/search?q=Ravi", timeout=5)
            with ctx.exception as err:
                self.assertEqual(err.code, 502)
                body = err.read().decode("utf-8")
                self.assertNotIn(fake_token_like, body)
                self.assertIn("[REDACTED]", body)
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=5)

    def test_head_health_and_root_return_200_with_security_headers(self):
        for path, expected_ct in (("/api/health", "application/json"), ("/", "text/html")):
            req = urllib.request.Request(f"{self.base_url}{path}", method="HEAD")
            with urllib.request.urlopen(req, timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertIn(expected_ct, resp.headers.get("Content-Type", ""))
                self.assertEqual(resp.headers.get("X-Content-Type-Options"), "nosniff")
                self.assertEqual(resp.headers.get("X-Frame-Options"), "DENY")
                self.assertEqual(resp.read(), b"")

        miss = urllib.request.Request(f"{self.base_url}/api/missing", method="HEAD")
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(miss, timeout=5)
        with ctx.exception as err:
            self.assertEqual(err.code, 404)

    def test_default_port_reads_env_and_trust_proxy_isolates_rate_limits(self):
        import os
        from unittest.mock import patch
        from shop_memory.web import _default_port

        with patch.dict(os.environ, {"PORT": "9123"}):
            self.assertEqual(_default_port(), 9123)
        with patch.dict(os.environ, {"PORT": "not-a-port"}):
            self.assertEqual(_default_port(), 8000)
        with patch.dict(os.environ, {"PORT": "99999"}):
            self.assertEqual(_default_port(), 8000)

        server = create_server(
            host="127.0.0.1",
            port=0,
            memory=LocalMemory(),
            rate_limit_read=1,
            rate_limit_write=1,
            trust_proxy=True,
        )
        host, port = server.server_address[:2]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            # Two distinct rightmost proxy IPs each get their own bucket even if client prepends spoofed value
            r1 = urllib.request.Request(f"http://{host}:{port}/api/state", headers={"X-Forwarded-For": "spoofed, 203.0.113.10"})
            with urllib.request.urlopen(r1, timeout=5) as resp:
                self.assertEqual(resp.status, 200)

            r2 = urllib.request.Request(f"http://{host}:{port}/api/state", headers={"X-Forwarded-For": "spoofed, 203.0.113.11"})
            with urllib.request.urlopen(r2, timeout=5) as resp:
                self.assertEqual(resp.status, 200)

            r1_again = urllib.request.Request(f"http://{host}:{port}/api/state", headers={"X-Forwarded-For": "different-spoof, 203.0.113.10"})
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(r1_again, timeout=5)
            with ctx.exception as err:
                self.assertEqual(err.code, 429)

            # Matching HTTPS Host/Origin behind Render proxy succeeds with HSTS
            demo_req = urllib.request.Request(
                f"http://{host}:{port}/api/demo",
                data=b"{}",
                headers={
                    "Content-Type": "application/json",
                    "Host": "contextcon-shop-memory.onrender.com",
                    "Origin": "https://contextcon-shop-memory.onrender.com",
                    "X-Forwarded-Proto": "https",
                },
                method="POST",
            )
            with urllib.request.urlopen(demo_req, timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertIn("max-age=", resp.headers.get("Strict-Transport-Security", ""))
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=5)


if __name__ == "__main__":
    unittest.main()

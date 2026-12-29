import os
import unittest
from unittest.mock import patch

from shop_memory.agents import BillAgent, ReminderAgent, StockAgent
from shop_memory.demo import run
from shop_memory.memory import (
    LocalMemory,
    MekoMemory,
    MekoNotConfigured,
    _extract_results,
    _parse_mcp_response,
    make_memory,
    missing_meko_env,
)


def shop():
    memory = LocalMemory()
    return memory, BillAgent(memory), StockAgent(memory), ReminderAgent(memory)


class SharedMemoryTests(unittest.TestCase):
    def test_bill_math_and_memory(self):
        memory, bill, _, _ = shop()
        result = bill.create_bill("Ravi", "rice", 5, 60, 100, "Thursday", "evening")
        self.assertEqual(result["total"], 300)
        self.assertEqual(result["due"], 200)
        self.assertEqual(len(memory.all()), 2)

    def test_stock_agent_learns_from_bill_agent(self):
        _, bill, stock, _ = shop()
        bill.create_bill("Ravi", "rice", 5, 60, 100, "Thursday", "evening")
        check = stock.check_stock("rice", stock_left=8)
        self.assertEqual(check["sold"], 5)
        self.assertTrue(check["low"])
        self.assertEqual(check["reserve"], 5)

    def test_stock_ignores_other_items(self):
        _, bill, stock, _ = shop()
        bill.create_bill("Ravi", "sugar", 4, 50, 200, "Thursday", "evening")
        bill.create_bill("Priya", "rice", 2, 60, 120, "Thursday", "evening")
        check = stock.check_stock("rice", stock_left=8)
        self.assertEqual(check["sold"], 2)
        self.assertEqual(check["reserve"], 2)
        self.assertTrue(check["low"])

    def test_stock_not_low_no_alert(self):
        memory, bill, stock, _ = shop()
        bill.create_bill("Ravi", "rice", 5, 60, 300, "Thursday", "evening")
        check = stock.check_stock("rice", stock_left=80)
        self.assertFalse(check["low"])
        self.assertFalse(any(r.kind == "stock_alert" for r in memory.all()))

    def test_correction_reaches_reminder_agent(self):
        _, bill, _, reminder = shop()
        bill.create_bill("Ravi", "rice", 5, 60, 100, "Thursday", "evening")
        bill.correct_pay_day("Ravi", "Friday")
        early = reminder.remind("Ravi", today="Thursday")
        self.assertFalse(early["sent"])
        self.assertEqual(early["pay_day"], "Friday")
        on_day = reminder.remind("Ravi", today="Friday")
        self.assertTrue(on_day["sent"])
        self.assertIn("200 rupees", on_day["message"])
        self.assertIn("evening", on_day["message"])

    def test_multiple_customers_do_not_bleed_into_each_other(self):
        _, bill, _, reminder = shop()
        bill.create_bill("Ravi", "rice", 5, 60, 100, "Thursday", "evening")
        bill.create_bill("Priya", "milk", 2, 30, 10, "Monday", "morning")
        bill.correct_pay_day("Priya", "Tuesday")
        ravi = reminder.remind("Ravi", today="Thursday")
        self.assertTrue(ravi["sent"])
        self.assertEqual(ravi["due"], 200)
        self.assertIn("evening", ravi["message"])
        priya = reminder.remind("Priya", today="Monday")
        self.assertFalse(priya["sent"])
        self.assertEqual(priya["pay_day"], "Tuesday")

    def test_paid_in_full_no_reminder(self):
        _, bill, _, reminder = shop()
        bill.create_bill("Ravi", "rice", 5, 60, 300, "Friday", "evening")
        result = reminder.remind("Ravi", today="Friday")
        self.assertFalse(result["sent"])

    def test_empty_store_and_unknown_customer(self):
        _, _, stock, reminder = shop()
        self.assertFalse(reminder.remind("Nobody", today="Friday")["sent"])
        self.assertEqual(stock.check_stock("rice", stock_left=50)["sold"], 0)

    def test_decisions_are_traced(self):
        memory, bill, _, reminder = shop()
        bill.create_bill("Ravi", "rice", 5, 60, 100, "Friday", "evening")
        reminder.remind("Ravi", today="Thursday")
        decisions = [r for r in memory.all() if r.kind == "decision"]
        self.assertEqual(len(decisions), 1)
        self.assertIn("sent=false", decisions[0].text)

    def test_demo_runs_end_to_end(self):
        text = run(LocalMemory())
        self.assertIn("Hold the reminder", text)
        self.assertIn("annoy them", text)
        self.assertIn("200 rupees is pending", text)
        self.assertIn("Shared memory trace", text)
        self.assertIn("Retrieval evidence (local mirror of memory_search; no Meko call made).", text)
        self.assertIn("stock_agent -> memory_search(\"rice bill qty\")", text)
        self.assertIn("from [bill_agent]", text)

    def test_cross_agent_retrieval_trace_records_handoffs(self):
        memory, bill, stock, reminder = shop()
        bill.create_bill("Ravi", "rice", 5, 60, 100, "Thursday", "evening")
        bill.correct_pay_day("Ravi", "Friday")
        stock.check_stock("rice", stock_left=8)
        reminder.remind("Ravi", today="Thursday")

        ops = memory.ops()
        self.assertTrue(all(op.backend == "local" for op in ops))
        stock_recall = next(op for op in ops if op.op == "recall" and op.agent == "stock_agent")
        self.assertEqual(stock_recall.mcp_tool, "memory_search")
        self.assertIn(1, stock_recall.matched_seqs)
        self.assertIn("bill_agent", stock_recall.source_agents)

        rem_recall = next(op for op in ops if op.op == "recall" and op.agent == "reminder_agent")
        self.assertEqual(rem_recall.mcp_tool, "memory_search")
        self.assertEqual(set(rem_recall.matched_seqs), {1, 2, 3})
        self.assertEqual(rem_recall.source_agents, ["bill_agent"])


class MekoBoundaryTests(unittest.TestCase):
    def test_no_key_or_partial_key_stays_local_and_honest(self):
        for env, expected_missing in [
            ({}, ["MEKO_API_KEY", "MEKO_DATAPACK_ID"]),
            ({"MEKO_API_KEY": "only-key"}, ["MEKO_DATAPACK_ID"]),
            ({"MEKO_DATAPACK_ID": "only-pack"}, ["MEKO_API_KEY"]),
        ]:
            with self.subTest(env=list(env)):
                with patch.dict(os.environ, env, clear=True):
                    memory = make_memory()
                    self.assertEqual(missing_meko_env(), expected_missing)
                self.assertIsInstance(memory, LocalMemory)
                self.assertIn("local memory", memory.status())
                self.assertIn("not connected", memory.status())

    def test_cli_demo_reports_missing_meko_env_vars_honestly(self):
        with patch.dict(os.environ, {"MEKO_API_KEY": "secret-do-not-print"}, clear=True):
            output = run(LocalMemory())
        self.assertIn("Memory: local memory (in-process). Meko is not connected.", output)
        self.assertIn("Missing Meko env vars: MEKO_DATAPACK_ID.", output)
        self.assertNotIn("secret-do-not-print", output)

    def test_meko_without_key_refuses_instead_of_faking(self):
        meko = MekoMemory(api_key="", datapack_id="")
        with self.assertRaises(MekoNotConfigured):
            meko.remember("bill_agent", "bill", "customer=Ravi due=200")
        with self.assertRaises(MekoNotConfigured):
            meko.recall("Ravi")
        only_key = MekoMemory(api_key="stub-key", datapack_id="")
        with self.assertRaisesRegex(MekoNotConfigured, "MEKO_DATAPACK_ID"):
            only_key.recall("Ravi")

    def test_meko_adapter_sends_memory_add_to_mcp(self):
        meko = MekoMemory(api_key="test-key", datapack_id="pack-1")
        calls = []

        def fake_call(tool, arguments):
            calls.append((tool, arguments))
            return {}

        meko._call_tool = fake_call
        meko.remember("bill_agent", "bill", "customer=Ravi due=200")
        self.assertEqual(calls[0][0], "memory_add")
        self.assertEqual(calls[0][1]["datapack_id"], "pack-1")
        self.assertEqual(calls[0][1]["agent_id"], "bill_agent")

    def test_meko_recall_parses_results(self):
        meko = MekoMemory(api_key="test-key", datapack_id="pack-1")
        meko._call_tool = lambda tool, args: {
            "result": {
                "content": [
                    {"text": '{"results": [{"text": "[bill] customer=Ravi due=200"}]}'}
                ]
            }
        }
        records = meko.recall("Ravi due")
        self.assertEqual(records[0].kind, "bill")
        self.assertEqual(records[0].facts["due"], "200")

    def test_parse_mcp_response_and_extract_shapes(self):
        self.assertEqual(_parse_mcp_response(""), {})
        self.assertEqual(_parse_mcp_response('{"ok": true}'), {"ok": True})
        sse = "event: message\ndata: {\"result\": {\"structuredContent\": {\"results\": [{\"text\": \"[bill] due=50\"}]}}}\n"
        parsed = _parse_mcp_response(sse)
        self.assertEqual(_extract_results(parsed)[0]["text"], "[bill] due=50")
        self.assertEqual(_extract_results({"results": [{"text": "a"}]}), [{"text": "a"}])
        self.assertEqual(_extract_results({"result": {"content": [{"text": "plain text"}]}}), [{"text": "plain text"}])
        self.assertEqual(_extract_results({}), [])
        with self.assertRaises(RuntimeError):
            _parse_mcp_response("not valid json or sse")

    def test_stubbed_demo_runs_through_meko_adapter(self):
        store = []
        calls = []
        meko = MekoMemory(api_key="stub-key", datapack_id="stub-pack")

        def fake_call(tool, args):
            calls.append((tool, args))
            if tool == "memory_add":
                store.append({"text": args["text"], "agent_id": args["agent_id"]})
                return {}
            if tool == "memory_search":
                return {"results": store}
            return {}

        meko._call_tool = fake_call
        output = run(meko)
        self.assertIn("200 rupees is pending", output)
        self.assertIn("Meko is set up", output)
        self.assertIn("Retrieval evidence (live Meko MCP memory_search).", output)
        search_calls = [args for tool, args in calls if tool == "memory_search"]
        self.assertTrue(any(args.get("agent_id") == "stock_agent" for args in search_calls))
        self.assertTrue(any(args.get("agent_id") == "reminder_agent" for args in search_calls))
        ops = meko.ops()
        self.assertTrue(all(op.backend == "meko" for op in ops))
        self.assertTrue(any(op.op == "recall" and "bill_agent" in op.source_agents for op in ops))

    def test_meko_surfaces_mcp_error_envelopes(self):
        import io
        import urllib.request

        class FakeResp(io.BytesIO):
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        meko = MekoMemory(api_key="stub-key", datapack_id="stub-pack")
        with patch.object(
            urllib.request,
            "urlopen",
            return_value=FakeResp(b'{"jsonrpc":"2.0","id":1,"error":{"code":-32001,"message":"Invalid key"}}'),
        ):
            with self.assertRaisesRegex(RuntimeError, "Invalid key"):
                meko.recall("Ravi")

        with patch.object(
            urllib.request,
            "urlopen",
            return_value=FakeResp(b'{"jsonrpc":"2.0","id":1,"result":{"isError":true,"content":[{"text":"Datapack not found"}]}}'),
        ):
            with self.assertRaisesRegex(RuntimeError, "Datapack not found"):
                meko.remember("bill_agent", "bill", "customer=Ravi due=200")

    def test_meko_url_and_datapack_validation_and_secret_redaction(self):
        import io
        import urllib.request

        class FakeResp(io.BytesIO):
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        # Reject non-https non-loopback endpoint schemes
        bad_url_meko = MekoMemory(api_key="stub-key", datapack_id="pack-1", mcp_url="file:///etc/passwd")
        with self.assertRaises(ValueError):
            bad_url_meko.recall("Ravi")

        # Reject path traversal characters in datapack_id for REST check
        bad_pack_meko = MekoMemory(api_key="stub-key", datapack_id="../admin")
        with self.assertRaises(ValueError):
            bad_pack_meko.check_datapack()

        # Redact token-like strings echoed inside MCP error messages
        fake_token_like = "mko_tkn_" + "ExampleTokenValue123"
        meko = MekoMemory(api_key="stub-key", datapack_id="pack-1")
        with patch.object(
            urllib.request,
            "urlopen",
            return_value=FakeResp(
                f'{{"jsonrpc":"2.0","id":1,"error":{{"code":-32001,"message":"Bad token {fake_token_like}"}}}}'.encode("utf-8")
            ),
        ):
            with self.assertRaises(RuntimeError) as ctx:
                meko.recall("Ravi")
        self.assertNotIn(fake_token_like, str(ctx.exception))
        self.assertIn("[REDACTED]", str(ctx.exception))

    def test_latest_tolerates_non_numeric_timestamp_fact(self):
        from shop_memory.agents import latest
        from shop_memory.memory import Memory

        recs = [
            Memory(agent="bill_agent", kind="preference", text="old ts=notanumber", seq=1),
            Memory(agent="bill_agent", kind="preference", text="new ts=200", seq=2),
        ]
        self.assertEqual(latest(recs, "preference").seq, 2)


if __name__ == "__main__":
    unittest.main()

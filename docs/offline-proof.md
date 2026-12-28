# Offline Proof & Meko Connection Status

**Checked:** 28 Dec 2026 IST  
**Local credentials check:** No `MEKO_API_KEY` or `MEKO_DATAPACK_ID` found in shell environment or local `.env` files inside `/home/rookiie/Projects/contextcon-shop-memory`.

## Live Endpoint Reachability (No Credentials)
- `POST https://mcp.mekodata.ai/mcp` -> **HTTP 401** (2.66 s) — endpoint is live, reachable, and enforcing authentication.
- `GET https://api.mekodata.ai/api/v1/datapacks` -> **HTTP 401** (1.35 s) — REST API is live, reachable, and enforcing authentication.

## Exact Blocker for Live Meko Proof
The blocker is **credentials/provisioning only** (not network or code failure). To run a live proof against Meko Cloud (`https://mcp.mekodata.ai/mcp`), Sudharsan needs to:
1. Sign in / create a free Meko account at Meko Cloud.
2. Create one datapack for this shop project.
3. Generate an API key (`Settings > API Keys`).
4. Export both locally (never commit them):
   ```bash
   export MEKO_API_KEY=...
   export MEKO_DATAPACK_ID=...
   python3 -m shop_memory.demo
   ```
   Or launch the web UI with the same env vars:
   ```bash
   python3 -m shop_memory.web
   ```
5. Save one real trace output from that live run for the ContextCon final submission (18 Jan 2027).

## Workaround & Demo Fallback (If Meko Credentials Are Still Blocked)
- Both `python3 -m shop_memory.demo` and `python3 -m shop_memory.web` automatically use `LocalMemory` when either `MEKO_API_KEY` or `MEKO_DATAPACK_ID` is missing — zero faking, zero silent fallbacks.
- Both surfaces clearly display: `Memory: local store. Meko is not connected. No Meko call was made.`
- `MekoMemory` raises `MekoNotConfigured` if called without both keys, and now raises `RuntimeError` if an MCP reply contains a JSON-RPC `error` or `result.isError: true`.
- For the <5-minute demo, run the full Ravi & rice walkthrough on `LocalMemory`, show the honest `Local store` badge and the Connection Details dialog (with the exact shell env commands and MCP/REST endpoints), and note that switching to Meko Cloud requires zero code changes — only exporting the two env vars.

## Verified Offline Proof Path (Zero Keys, Zero Faking)
- **Command:** `python3 -m unittest discover -s tests -v`
- **Result:** `Ran 25 tests in 4.551s — OK`
  - `tests/test_shop.py` (17 tests): `BillAgent`, `StockAgent` (including per-item reserve isolation), `ReminderAgent`, correction override, multi-customer isolation, low-stock alerts, decision traces, missing/partial key honesty, `MekoMemory` MCP `memory_add` / `memory_search` contract, JSON & SSE MCP reply parsing, MCP `error`/`isError` envelope surfacing, and stubbed end-to-end demo through `MekoMemory`.
  - `tests/test_web.py` (8 tests): HTML/CSS/JS serving, warm-paper editorial palette check (zero purple/blue/indigo/violet/teal, zero CSS gradients), `/api/health`, `/api/state`, `/api/demo`, `/api/bill`, `/api/correction`, `/api/stock`, `/api/remind`, `/api/search` (including empty query and invalid limit), `/api/reset`, validation 400s (including single-token whitespace guard), path traversal blocking, unknown routes (404), and honest Meko-mode reset refusal.
- **Syntax checks:** `python3 -m py_compile shop_memory/*.py tests/*.py` OK; `node --check shop_memory/static/app.js` OK.

### Exact Demo Output (`python3 -m shop_memory.demo`)
```text
Memory: local store. Meko is not connected. No Meko call was made.

Day one. Ravi buys rice at the shop.
Bill agent: total 300 rupees, paid 100, 200 rupees pending. Ravi said Thursday.

Ravi corrects the shop. He gets salary on Friday.
Bill agent saves the correction once.

The stock agent was never told any of this directly.
Stock agent reads shared memory. Rice sold: 5. Left: 8. Low: True. Keep 5 aside for the regular customer.

Thursday. The reminder agent checks before sending.
Reminder agent: Hold the reminder. Ravi pays on Friday. Today is Thursday. Asking early will only annoy him.

Friday. Now the reminder goes out.
Reminder agent: Hi Ravi, 200 rupees is pending for the rice. Pay today if you can. We will deliver in the evening as you like.

Shared memory trace. Every agent wrote here. Every agent read here.
1. bill_agent [bill] Ravi bought 5 rice. Total 300 rupees. Paid 100 rupees.
2. bill_agent [preference] Ravi pays on Thursday and wants evening delivery.
3. bill_agent [preference] Correction. Ravi pays on Friday, not earlier.
4. stock_agent [stock_alert] rice is running low. Only 8 left after selling 5. Order more soon and keep 5 aside for the regular customer.
5. reminder_agent [decision] Hold the reminder. Ravi pays on Friday. Today is Thursday. Asking early will only annoy him.
6. reminder_agent [decision] Hi Ravi, 200 rupees is pending for the rice. Pay today if you can. We will deliver in the evening as you like.
```

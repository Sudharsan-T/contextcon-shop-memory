# Offline Proof & Meko Connection Status

**Checked:** 28 Dec 2026 IST  
**Local credentials check:** No `MEKO_API_KEY` or `MEKO_DATAPACK_ID` found in shell environment or local `.env` files inside `/home/rookiie/Projects/contextcon-shop-memory`.

## Live Endpoint Reachability (No Credentials)
- `POST https://mcp.mekodata.ai/mcp` → **HTTP 401** (1.30 s) — endpoint is live, reachable, and enforcing authentication.
- `GET https://api.mekodata.ai/api/v1/datapacks` → **HTTP 401** (1.30 s) — REST API is live, reachable, and enforcing authentication.

## Exact Blocker for Live Meko Proof
The blocker is **credentials/provisioning only** (not network or code failure). To run a live proof against Meko Cloud (`https://mcp.mekodata.ai/mcp`), Sudharsan needs to:
1. Sign in / create a free Meko account at Meko Cloud.
2. Create one datapack for this shop project.
3. Generate an API key (`Settings > API Keys`, prefix `mko_tkn_`).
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
5. Save one real trace output from that live run for the ContextCon final submission (18 Jan 2027, 1:29 PM IST).

## Workaround & Demo Fallback (If Meko Credentials Are Still Blocked)
- Both `python3 -m shop_memory.demo` and `python3 -m shop_memory.web` automatically use `LocalMemory` when either `MEKO_API_KEY` or `MEKO_DATAPACK_ID` is missing — zero faking, zero silent fallbacks.
- Both surfaces clearly display: `Memory: local store. Meko is not connected. No Meko call was made.`
- Every retrieval trace row honestly badges `LOCAL` (never `MEKO MCP`) while documenting its 1:1 Meko MCP tool mapping (`memory_add` / `memory_search`).
- `MekoMemory` raises `MekoNotConfigured` if called without both keys, and raises `RuntimeError` if an MCP reply contains a JSON-RPC `error` or `result.isError: true`.

## Verified Offline Proof Path (Zero Keys, Zero Faking)
- **Tests:** `python3 -m unittest discover -s tests -v` → **26 tests OK** (`4.55s`)
  - `tests/test_shop.py` (18 tests): agent math/isolation/correction/decision traces, **cross-agent retrieval handoff trace (`stock_agent ← bill_agent`, `reminder_agent ← bill_agent`)**, gender-neutral `"annoy them"`, missing/partial key honesty, `MekoMemory` `memory_add`/`memory_search` + `agent_id` attribution, JSON & SSE MCP reply parsing, MCP `error`/`isError` envelope surfacing, stubbed end-to-end demo through `MekoMemory`.
  - `tests/test_web.py` (8 tests): HTML/CSS/JS serving, warm-paper editorial palette guard (zero purple/blue/indigo/violet/gradients), `/api/health`, `/api/state`, `/api/demo` (including `trace` handoffs), `/api/bill`, `/api/correction`, `/api/stock`, `/api/remind`, `/api/search` (including `ui_search` trace op & validation 400s), `/api/reset`, path traversal blocking, unknown routes (404), honest Meko-mode reset refusal.
- **Syntax checks:** `python3 -m py_compile shop_memory/*.py tests/*.py` OK; `node --check shop_memory/static/app.js` OK.
- **Browser checks (28 Dec 2026):**
  - Desktop `1280×800`: golden flow **36 ms**, `overflow: false` (`scrollWidth 1265 / innerWidth 1280`), `body` `rgb(244, 238, 227)` (`#f4eee3`), primary CTA `rgb(70, 88, 36)` (`#465824`), **Reads only** filter (`4` rows, `6` memory cards preserved), `#3` Record Inspector modal OK, `Friday` search (`3` cards, `ui_search` appended → `5` reads), zero console errors.
  - Mobile `390×844` (rendered `391×845`): `overflow: false` (`scrollWidth 376 / innerWidth 391`), `0` overflowing elements, `.seq-link` height `44px`, backend modal opens with `overflow: false`, visual screenshot inspected clean.

### Exact Demo Output (`python3 -m shop_memory.demo`, 0.12s)
```text
Memory: local store. Meko is not connected. No Meko call was made.

Day one. Ravi buys rice at the shop.
Bill agent: total 300 rupees, paid 100, 200 rupees pending. Ravi said Thursday.

Ravi corrects the shop. He gets salary on Friday.
Bill agent saves the correction once.

The stock agent was never told any of this directly.
Stock agent reads shared memory. Rice sold: 5. Left: 8. Low: True. Keep 5 aside for the regular customer.

Thursday. The reminder agent checks before sending.
Reminder agent: Hold the reminder. Ravi pays on Friday. Today is Thursday. Asking early will only annoy them.

Friday. Now the reminder goes out.
Reminder agent: Hi Ravi, 200 rupees is pending for the rice. Pay today if you can. We will deliver in the evening as you like.

Shared memory trace. Every agent wrote here. Every agent read here.
1. bill_agent [bill] Ravi bought 5 rice. Total 300 rupees. Paid 100 rupees.
2. bill_agent [preference] Ravi pays on Thursday and wants evening delivery.
3. bill_agent [preference] Correction. Ravi pays on Friday, not earlier.
4. stock_agent [stock_alert] rice is running low. Only 8 left after selling 5. Order more soon and keep 5 aside for the regular customer.
5. reminder_agent [decision] Hold the reminder. Ravi pays on Friday. Today is Thursday. Asking early will only annoy them.
6. reminder_agent [decision] Hi Ravi, 200 rupees is pending for the rice. Pay today if you can. We will deliver in the evening as you like.

Retrieval evidence (local mirror of memory_search; no Meko call made).
3. bill_agent -> memory_search("Ravi preference pay_day") read [#2, #1] from [bill_agent] (0.05 ms)
5. stock_agent -> memory_search("rice bill qty") read [#1] from [bill_agent] (0.01 ms)
7. reminder_agent -> memory_search("Ravi bill preference due pay_day") read [#1, #3, #2] from [bill_agent] (0.01 ms)
9. reminder_agent -> memory_search("Ravi bill preference due pay_day") read [#1, #5, #3, #2] from [bill_agent, reminder_agent] (0.01 ms)
```

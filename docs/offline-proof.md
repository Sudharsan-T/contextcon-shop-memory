# Offline Proof & Meko Connection Status

**Checked:** 27 Dec 2026  
**Local credentials check:** No `MEKO_API_KEY` or `MEKO_DATAPACK_ID` found in shell environment or local `.env` files across `/home/rookiie/Projects`.

## Exact Blocker for Live Meko Proof
To run a live proof against Meko Cloud (`https://mcp.mekodata.ai/mcp`), Sudharsan needs to:
1. Sign in / create a free Meko account at Meko Cloud.
2. Create one datapack for this shop project.
3. Generate an API key (`Settings > API Keys`).
4. Export both locally (never commit them):
   ```bash
   export MEKO_API_KEY=...
   export MEKO_DATAPACK_ID=...
   python3 -m shop_memory.demo
   ```

## Verified Offline Proof Path (Zero Keys, Zero Faking)
- **Command:** `python3 -m unittest discover -s tests -v`
- **Result:** `Ran 16 tests in 0.005s — OK`
  - Covers `BillAgent`, `StockAgent`, `ReminderAgent`, correction override, multi-customer isolation, low-stock alerts, decision traces, missing/partial key honesty, `MekoMemory` MCP `memory_add` / `memory_search` contract, JSON & SSE MCP reply parsing, and stubbed end-to-end demo through `MekoMemory`.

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

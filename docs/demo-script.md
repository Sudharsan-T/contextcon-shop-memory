# Demo Script (Under 5 Minutes)

**Target:** ContextCon final demo (18 Jan 2027, 1:29 PM IST) — **~3 min 45 sec** total runtime (comfortably under 5 min).  
**Setup before presenting:**

```bash
python3 -m shop_memory.web
# Opens at http://127.0.0.1:8000
```

If Meko credentials are provisioned (`MEKO_API_KEY` and `MEKO_DATAPACK_ID`), export them before starting the server. Otherwise the UI stays cleanly on `LocalMemory`, badges every trace row `LOCAL`, and states so honestly.

## Timeline

### 0:00 – 0:30 · Problem & Architecture
- Open `http://127.0.0.1:8000`.
- Point to the hero & **How the agents coordinate** diagram:
  > "Small shops keep bills, stock, and reminder notes in separate places. Shop Memory runs three focused agents — `BillAgent`, `StockAgent`, and `ReminderAgent` — that never call each other directly. Everything flows through one shared memory store."
- Point to the honest status badge (`Local store` if Meko keys aren't exported, or `Meko MCP` if configured).

### 0:30 – 1:15 · Golden Flow — Ravi & Rice Story (One Click)
- Click **Run Ravi story** in the top header (completes in <1s).
- Narrate the 6 records on the **Memory board** and the 3 columns of **Shop ledger snapshot**:
  1. `bill_agent` saves Ravi's bill (5 rice × ₹60 = ₹300, ₹100 paid, **₹200 due**, **Thursday**, evening delivery).
  2. `bill_agent` saves one **Correction** memory (`#3`: **Friday**, not earlier).
  3. `stock_agent` — never called by `BillAgent` — sees 5 sold, 8 left, flags **Low stock**, keeps **5 aside** for the regular customer.
  4. `reminder_agent` checks on **Thursday** → **Held**.
  5. `reminder_agent` checks on **Friday** → **Sent** (₹200 pending, evening delivery).

### 1:15 – 2:00 · The Demo Moment — Retrieval & Handoff Trace
- Scroll to **Retrieval & handoff trace**.
- Point straight at the green **Cross-agent handoff proven** banner:
  > "`stock_agent` read `#1` from `bill_agent`. `reminder_agent` read `#1, #5, #3, #2` from `bill_agent` — zero direct agent-to-agent calls."
- Click **Reads only** to isolate the `memory_search` operations.
- Click the **`#3`** chip to open the Record Inspector modal.
- Show **Extracted facts** (`customer`, `pay_day=Friday`, `delivery=evening`, `ts`) and **Raw memory text**:
  > "Facts and timestamps travel inside the text itself, so conflict resolution works identically in `LocalMemory` and in Meko Cloud relevance search."
- Close the modal and switch back to **All ops**.

### 2:00 – 2:45 · Live Recall & Isolation Proof
- Type `Friday` in the Memory Board search bar and submit **Recall** (or pause for debounced search).
- Point out the 3 matching memories **and** the new **`ui_search` `memory_search`** row appended live to the trace.
- Click **Clear**. Optionally add a quick `Priya` / `milk` bill in the **Bill** tab to show multi-customer isolation and per-item stock reserves.

### 2:45 – 3:30 · Meko Backend Status & Zero-Fake Fallback
- Click **Local store** pill in the header to open **Shared memory backend**.
- Show `https://mcp.mekodata.ai/mcp`, `https://api.mekodata.ai/api/v1`, and the **Copy commands** snippet.
- State clearly:
  - With Meko credentials set: live MCP `memory_add` and `memory_search` (with `agent_id` attribution) run against the shared datapack; rows badge `MEKO MCP`.
  - Without credentials: the app refuses to fake a connection, stays on `LocalMemory`, badges rows `LOCAL`, and requires zero code changes once `MEKO_API_KEY` and `MEKO_DATAPACK_ID` are exported.

### 3:30 – 3:45 · Wrap & Close
- Mention zero external dependencies (Python stdlib only), **26 passing tests**, mobile responsiveness (390×844 verified), and CLI parity (`python3 -m shop_memory.demo`).
- Take questions.

# Demo Script (Under 5 Minutes)

**Target:** ContextCon final demo (18 Jan 2027) — **~3 min 45 sec** total runtime (comfortably under 5 min).  
**Setup before presenting:**
```bash
python3 -m shop_memory.web
# Opens at http://127.0.0.1:8000
```
If Meko credentials are provisioned in your shell (`MEKO_API_KEY` and `MEKO_DATAPACK_ID`), export them before starting the server. Otherwise the UI stays cleanly on `LocalMemory` and states so honestly.

## Timeline

### 0:00 – 0:30 · Problem & Architecture
- Open `http://127.0.0.1:8000`.
- Point to the hero & **How the agents coordinate** diagram:
  > "Small shops keep bills, stock, and reminder notes in separate places. Shop Memory runs three focused agents — `BillAgent`, `StockAgent`, and `ReminderAgent` — that never call each other directly. Everything flows through one shared memory store."
- Point to the honest status badge (`Local store` if Meko keys aren't set, or `Meko MCP` if configured).

### 0:30 – 1:15 · Run the Ravi & Rice Story (One Click)
- Click **Run Ravi story** in the top header (or empty state).
- Narrate the 6 records appearing on the Memory Board and the 3 columns of the Shop Ledger Snapshot:
  1. `bill_agent` saves Ravi's bill (5 rice × ₹60 = ₹300, ₹100 paid, **₹200 due**) and his original pay day (**Thursday**, evening delivery).
  2. `bill_agent` saves one **Correction** memory (**Friday**, not earlier).
  3. `stock_agent` — never called by `BillAgent` — reads the bill, sees 5 sold and 8 left, flags **Low stock**, and recommends keeping **5 aside** for the regular customer.
  4. `reminder_agent` checks on **Thursday** -> **Held** (avoids annoying Ravi early).
  5. `reminder_agent` checks on **Friday** -> **Sent** (₹200 pending, evening delivery).

### 1:15 – 2:00 · Live Recall & Trace Inspection
- Type `Friday` into the search bar and pause briefly — debounced live `memory.recall()` filters the trace to the 3 matching memories.
- Click the **Correction** memory card to open the Record Inspector modal.
- Show **Extracted facts** (`customer`, `pay_day`, `delivery`, `ts`) and **Raw memory text**:
  > "Facts travel inside the text itself, so the exact same record works identically in `LocalMemory` and in Meko Cloud."
- Close the modal and click **Clear**.

### 2:00 – 2:45 · Show Isolation & Guardrails (Optional Live Action)
- Click the **Bill** tab, enter `Priya` / `milk` / `2` / `30` / `10` / `Monday` / `morning` and submit (point out the optimistic card settling into the ledger).
- Mention multi-customer isolation and per-item stock reserve isolation (buying sugar won't distort rice's reserve count), plus single-token validation if someone types a space.

### 2:45 – 3:30 · Meko Backend Status & Zero-Fake Fallback
- Click **Local store** pill in the header to open **Shared memory backend**.
- Show the configured endpoints (`https://mcp.mekodata.ai/mcp` and `https://api.mekodata.ai/api/v1`) and the **Copy commands** snippet.
- State clearly:
  - If Meko is connected: live MCP `memory_add` and `memory_search` run against the shared datapack.
  - If Meko keys are not yet exported: the app refuses to fake a connection, stays on `LocalMemory`, and requires zero code changes once `MEKO_API_KEY` and `MEKO_DATAPACK_ID` are set.

### 3:30 – 3:45 · Wrap & Close
- Mention zero external dependencies (Python stdlib only), **25 passing unit/web tests**, and CLI parity (`python3 -m shop_memory.demo`).
- Take questions.

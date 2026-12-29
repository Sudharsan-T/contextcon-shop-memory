# DEMO.md — Exact Judge Click Walkthrough

Every button label, tab, chip, and expected output below matches the live UI verbatim.  
**Zero API keys required. Zero fake trace.**

## Start the App

```bash
python3 -m shop_memory.web
```

Open `http://127.0.0.1:8000`.

> **Honest backend note (when Meko keys are missing):**  
> Without both `MEKO_API_KEY` and `MEKO_DATAPACK_ID` set in the server environment, the app runs strictly on **local memory (in-process)** and makes **zero** network calls to Meko Cloud. Both env var names (never values) are reported under **Missing env vars**.

---

## Exact Demo Clicks (Under 2 Minutes)

### 1. Verify Honest Local State & No Fake Trace (On Load)
- Look at the top-right status pill: **`Local memory`** (amber/peach dot, not green).
- Look at the status banner directly under the hero:
  - Expected text: `Memory: local memory (in-process). Meko is not connected (Missing MEKO_API_KEY and MEKO_DATAPACK_ID). No Meko call was made.`
- Look at **Interactive Walkthrough · Shared Memory Map**:
  - Badge reads **`Preview guide (static)`** — this 6-step guide explains the flow before you run anything.
  - **`Live ops (0)`** toggle is **disabled** until real backend ops exist.
- Scroll to **Memory board**:
  - Expected empty state: **`No memories recorded yet`**, metric cards all show **`0`**.
- Scroll to **Retrieval & handoff trace**:
  - Expected empty state: **`No operations recorded yet — no fake trace is preloaded.`**
  - Subtitle confirms: `Local memory trace — no Meko call was made. Missing MEKO_API_KEY and MEKO_DATAPACK_ID. Maps 1:1 to Meko MCP memory_add and memory_search once MEKO_API_KEY and MEKO_DATAPACK_ID are exported.`

### 2. Run the Golden Flow (1 Click)
- Click **`Run Ravi story`** in the header (or inside the empty **Memory board**).
- Expected result:
  - **Metrics:** `6` Memories · `1` Bill · `2` Preferences · `1` Stock alerts · `2` Decisions.
  - **Last Agent Output** card appears: `Bill saved (₹300 total, ₹200 due), pay day corrected to Friday, stock flagged (8 left), Thursday held, Friday sent.`
  - **Shop ledger snapshot:**
    - **Customer balances:** `Ravi` (`Pay day corrected` · `5 rice · Total ₹300 · Pays Friday · evening delivery`)
    - **Low-stock alerts:** `rice` (`8 left` · `Sold 5 · Keep 5 aside for regular customer`)
    - **Reminder decisions:** `Ravi · Friday` (**`Sent`**) and `Ravi · Thursday` (**`Held`**)

### 3. Verify Real Live Ops in the Centerpiece
- Click **`Live ops (10)`** in the **Interactive Walkthrough · Shared Memory Map** header.
- Expected result:
  - Badge switches to **`Live · Local trace`**.
  - Every step badge reads **`local remember`** or **`local recall`** (never claiming a live Meko MCP call).
- Click **`Next →`** through the steps to inspect actual backend calls recorded in this run.

### 4. Inspect the Cross-Agent Handoff Trace (The Demo Moment)
- Scroll to **Retrieval & handoff trace**.
- Expected header count: **`10 ops · 4 reads · 6 writes`**.
- Expected green **Cross-agent handoff proven** banner:
  - `stock_agent read #1 from bill_agent · reminder_agent read #1, #3, #2 from bill_agent — zero direct agent-to-agent calls.`
  - Note: Record `#5` (written by `reminder_agent` itself on Thursday) is excluded from cross-agent claims so attribution stays exact.
- Check the badges on every trace row:
  - **`LOCAL`** + **`local remember`** (`· maps to memory_add`) or **`local recall`** (`· maps to memory_search`).
  - Never shows **`MEKO MCP`** unless real Meko credentials are active.
- Click **`Reads only`** to isolate the 4 `local recall` rows.
- Click the **`#3`** chip on `reminder_agent`’s read row to open the **Record details** modal.
  - Verify **Extracted facts** includes `customer=Ravi`, `pay_day=Friday`, `delivery=evening`, and `ts=<nanoseconds>`.
  - Verify **Raw memory text** shows `Correction. Ravi pays on Friday, not earlier. ...`.
- Click **`Close`**, then click **`All ops`**.

### 5. Run a Live Recall Search (Appends Real Trace Op)
- In the **Memory board** search box, type **`Friday`**.
- Click **`Recall`**.
- Expected result:
  - Search banner shows matching memories (`3 recall matches for “Friday”`).
  - Scroll to **Retrieval & handoff trace**: count increments to **`11 ops · 5 reads · 6 writes`** with a new **`ui_search`** **`local recall`** row appended live.
- Click **`Clear`** to return to all 6 records.

### 6. Check the Meko Key Missing Note & Setup Details
- Click **`Local memory`** in the header (or **`Connection details`** in the status banner).
- Expected **Shared memory backend** modal:
  - Heading: **`Local memory (in-process)`**
  - **Meko environment check → Missing env vars:** **`MEKO_API_KEY, MEKO_DATAPACK_ID`**
  - Note: `No Meko call is attempted while either variable is missing.`
  - Endpoints shown: `https://mcp.mekodata.ai/mcp` and `https://api.mekodata.ai/api/v1`
  - Keys are **shell-only** (no browser API key input field exists).
- Click **`Done`**.

### 7. Optional — Reset Back to Clean Empty State
- Click **`Reset local store`** on the **Memory board**.
- Click **`Reset store`** in the confirmation dialog.
- Expected result: Metrics return to `0`, **`Live ops (0)`** disables again, trace returns to empty (`no fake trace is preloaded`).

---

## CLI Parity & Tests

```bash
# CLI story + local memory label + missing env note + retrieval evidence
python3 -m shop_memory.demo

# Full test suite (zero external packages)
python3 -m unittest discover -s tests -v
```

## Switching to Live Meko Cloud (Zero Code Changes)

Set both env vars in your shell (never commit keys or paste them into the browser):

```bash
export MEKO_API_KEY=your_key_here
export MEKO_DATAPACK_ID=your_datapack_id_here
python3 -m shop_memory.web
```

When both are set, the header pill changes to **`Meko MCP`**, **Missing env vars** changes to `None (MEKO_API_KEY and MEKO_DATAPACK_ID are set)`, and trace rows badge **`MEKO MCP`** with **`memory_add`** / **`memory_search`**.

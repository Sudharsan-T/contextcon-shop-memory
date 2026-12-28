# SUBMISSION.md — Shop Memory (ContextCon)

**Project:** Shop Memory — Three Shop Agents, One Shared Memory Ledger  
**Event:** ContextCon: Remember Everything (HackerEarth / YugabyteDB / Meko)  
**Deadline:** 18 Jan 2027, 1:29 PM IST (17 Jan 2027, 11:59 PM PT)  
**Repository:** `https://github.com/Sudharsan-T/contextcon-shop-memory`  
**Target Prize / Track:** **Best Use of Shared Memory ($1,000)** · Auditability / Traceability open track  
**License:** MIT (`LICENSE`)  
**Runtime dependencies:** Zero (Python standard library only)

---

## One-Line Pitch

Three small shop agents (`BillAgent`, `StockAgent`, `ReminderAgent`) never call each other directly — they coordinate solely through one shared memory layer (`MekoMemory` over MCP or honest `LocalMemory` fallback) and leave a clickable read/write retrieval trace proving every cross-agent handoff.

## Problem & Real-World Impact

In a small neighborhood shop, the bill book, stock list, and reminder notes live in different places. When a customer says *"I get paid on Friday, not Thursday"*, the reminder note doesn't know — so the customer gets nudged on the wrong day or for the wrong amount, and low stock goes unnoticed until the shelf is empty.

**Shop Memory** solves that with zero inter-agent coupling:
- `BillAgent` writes bills and pay-day corrections once.
- `StockAgent` recalls bills for an item from shared memory, calculates total sold + regular customer reserve, and flags low stock.
- `ReminderAgent` recalls the latest bill and latest correction (resolved by portable `ts=` embedded inside memory text), holds early nudges, and sends the right ₹ amount and delivery window on pay day.

## Architecture

```text
BillAgent ─────────┐
  memory_add       │
  (bill, pref,     ▼
   correction)   ┌───────────────────────────────┐
                 │  Shared Memory Layer          │
                 │  - LocalMemory (no-key demo)  │
                 │  - MekoMemory  (MCP live)     │
                 │    https://mcp.mekodata.ai/mcp│
                 └───────────────────────────────┘
                   ▲                           ▲
     memory_search │                           │ memory_search
     + agent_id    │                           │ + agent_id
            StockAgent                  ReminderAgent
            (low-stock alert)           (hold vs send decision)
```

Every `remember()` and `recall()` call is logged as a `MemoryOp` containing:
- `op_id`, `op` (`remember` / `recall`), `mcp_tool` (`memory_add` / `memory_search`)
- `backend` (`local` or `meko` — never faked)
- `agent` (caller) and `source_agents` (distinct writer agents whose memories were returned)
- `matched_seqs` (clickable `#seq` chips in the UI linking straight to the Record Inspector)
- `elapsed_ms`

## Sponsor Proof — Meko Integration & Current Live Blocker

### What is built & tested
- Real MCP client in [`shop_memory/memory.py`](shop_memory/memory.py) targeting `https://mcp.mekodata.ai/mcp` (JSON & SSE parsing, Bearer auth, `User-Agent`, `error` / `isError` envelope surfacing).
- Shared `datapack_id` across all three agents; `agent_id` passed on both `memory_add` and `memory_search` for audit attribution.
- Portable `key=value` facts embedded inside memory text (`customer=`, `item=`, `due=`, `pay_day=`, `ts=`) so records behave identically in `LocalMemory` and Meko Cloud relevance search.
- Stubbed MCP contract tests prove `memory_add`, `memory_search` (with `agent_id`), SSE/JSON parsing, and error-envelope handling end to end.
- **UI Sponsor Proof panel:** **Retrieval & Handoff Trace** visibly shows `stock_agent read #1 from bill_agent · reminder_agent read #1, #5, #3, #2 from bill_agent — zero direct agent-to-agent calls.`

### Honest Live Blocker (Exact)
- **Live probe (28 Dec 2026 IST):** `POST https://mcp.mekodata.ai/mcp` → **HTTP 401** (1.30s); `GET https://api.mekodata.ai/api/v1/datapacks` → **HTTP 401** (1.30s). Endpoints are live and enforcing auth.
- **Blocker:** `MEKO_API_KEY` and `MEKO_DATAPACK_ID` are not yet provisioned in this environment.
- **Zero-fake fallback:** Without both env vars, CLI and Web UI stay on `LocalMemory` and state explicitly: `Memory: local store. Meko is not connected. No Meko call was made.` Every trace row is badged `LOCAL` (never `MEKO MCP`). Exporting the two env vars switches to live Meko Cloud with **zero code changes**.

## Rubric Alignment

| Criterion (Weight) | Evidence in Repo |
|---|---|
| **Use of Meko (30%)** | `MekoMemory` MCP adapter (`memory_add`, `memory_search`, `datapack_id`, `agent_id`), visible Retrieval & Handoff Trace, honest 401 probe & env-only config (live credential run pending) |
| **Impact & Usefulness (25%)** | Concrete small-shop problem: prevents wrong-day payment nudges, keeps stock reserves per item, isolates multi-customer records |
| **Technical Execution (20%)** | Zero external dependencies, thread-safe HTTP server, strict validation & path-traversal guards, 26 passing tests, `py_compile` + `node --check` clean |
| **Innovation (15%)** | Portable text-embedded facts (`ts=` conflict resolution), full read/write cross-agent audit trace linking reader calls back to writer `#seq` IDs |
| **Presentation (10%)** | Warm-paper editorial UI (zero purple/blue/gradients), responsive down to 390×844, 36 ms golden flow, 30s README quickstart, <5 min demo script |

## 30-Second Reproduction (No Keys Needed)

```bash
git clone https://github.com/Sudharsan-T/contextcon-shop-memory.git
cd contextcon-shop-memory
python3 -m unittest discover -s tests -v   # 26 tests OK
python3 -m shop_memory.demo                # CLI demo + retrieval trace (~0.12s)
python3 -m shop_memory.web                 # http://127.0.0.1:8000 -> click "Run Ravi story"
```

With live Meko credentials (shell only, never entered in browser):

```bash
export MEKO_API_KEY=your_key_here
export MEKO_DATAPACK_ID=your_datapack_id_here
python3 -m shop_memory.web
```

## Demo Video Plan (< 5 Minutes)

Full spoken script: [`docs/demo-script.md`](docs/demo-script.md) (**~3 min 45 sec**).
- **0:00–0:30** Problem, 3-agent architecture, honest status badge.
- **0:30–1:15** Click **Run Ravi story** → 6 memories, Thursday Held, Friday Sent, low-stock alert.
- **1:15–2:00** **Demo Moment:** Retrieval & Handoff Trace (`stock_agent ← bill_agent #1`, `reminder_agent ← bill_agent #1, #3, #2`) + click `#3` Correction to inspect portable `ts=` facts.
- **2:00–2:45** Live `recall()` search (`Friday`) appends `ui_search` trace op; quick isolation note.
- **2:45–3:30** Backend dialog (`https://mcp.mekodata.ai/mcp`), honest local fallback, zero-code-change switch.
- **3:30–3:45** Zero deps, 26 passing tests, CLI parity, close.

## Known Limits

- Live Meko Cloud run has **not** yet been executed (awaiting `MEKO_API_KEY` + `MEKO_DATAPACK_ID`).
- Agent decision rules are deterministic Python tailored to the shop scenario (no LLM calls).
- In-process `LocalMemory` resets when the process restarts.
- No screenshots committed in git (verified live in headless desktop 1280×800 and mobile 390×844 viewports).

## Links

- [`README.md`](README.md) — 30-second Judge Quickstart
- [`CAPTAIN.md`](CAPTAIN.md) — Rubric, gap audit, task board, tracker
- [`docs/demo-script.md`](docs/demo-script.md) — <5 min demo script
- [`docs/offline-proof.md`](docs/offline-proof.md) — Verified offline output & live 401 probe
- [`docs/meko-notes.md`](docs/meko-notes.md) — Official Meko docs notes (26 Dec 2026)

# Shop Memory

Three small shop agents run one small shop. They never message each other directly; instead, they share one memory store so what one agent learns, the other two can immediately read — with an interactive 6-step walkthrough and a full read/write retrieval trace proving every handoff.

## 30-Second Judge Quickstart (Zero Keys Needed)

```bash
python3 -m shop_memory.web
```

1. Open `http://127.0.0.1:8000` (verified on desktop `1280×800` and mobile `375×812`).
2. Step through the **Interactive Shared Memory Map** (`01` → `06`) or click **Run Ravi story** — creates 6 memories and 10 trace ops across `bill_agent`, `stock_agent`, and `reminder_agent`.
3. Toggle **Live ops** in the centerpiece or scroll to **Retrieval & handoff trace** to see the **Demo Moment**:
   - `stock_agent` read `#1` from `bill_agent` (low stock + reserve 5).
   - `reminder_agent` read `#1, #3, #2` from `bill_agent` (Correction `#3` moves pay day Thursday → Friday, so Thursday is **Held** and Friday is **Sent**).
4. Click any **`#seq`** chip (e.g. `#3`) to inspect raw text and portable `key=value` facts.
5. Type `Friday` in search to run live `recall()` — appends a `ui_search` trace op.

CLI parity (prints story + memory trace + retrieval evidence in ~0.12s):

```bash
python3 -m shop_memory.demo
```

Run the test suite (35 tests, zero external dependencies):

```bash
python3 -m unittest discover -s tests -v
```

### Hosted Deploy (Render Blueprint — Zero-Secret Demo Ready)

A Render Blueprint is included in [`render.yaml`](render.yaml):
- **Build command:** `python3 -m py_compile shop_memory/*.py`
- **Start command:** `python3 -m shop_memory.web --host 0.0.0.0 --port $PORT`
- **Health check path:** `/api/health` (supports `GET` and `HEAD`)
- **Env vars:** `TRUST_PROXY=1` (per-client rate limiting behind Render's proxy); `MEKO_API_KEY` and `MEKO_DATAPACK_ID` optional (`sync: false`, leave unset for the honest `LocalMemory` hosted demo).

> Note: No live Render URL is deployed yet — create a Blueprint/Web Service from this repo in Render to publish one. On `LocalMemory`, state is ephemeral in-process memory shared across visitors until restart or **Reset local store**.

### Connect Live Meko Cloud (When Credentials Are Set)

Keys are read **only** from shell/host environment variables (never entered in the browser, never committed):

```bash
export MEKO_API_KEY=your_key_here
export MEKO_DATAPACK_ID=your_datapack_id_here
python3 -m shop_memory.web
```

> **Honest status:** No `MEKO_API_KEY` or `MEKO_DATAPACK_ID` is provisioned in this environment yet (`mcp.mekodata.ai/mcp` returns HTTP 401 reachable). Without both env vars, both CLI and Web UI stay on `LocalMemory` and label every trace row `LOCAL` (`Meko is not connected. No Meko call was made.`). Exporting those two variables switches to live Meko MCP with zero code changes.

## Why It Was Built

In a small shop, the bill book, stock list, and reminder notes live in different places, so customers get nudged on the wrong day or for the wrong amount. Built for **ContextCon** (deadline: **18 Jan 2027, 1:29 PM IST** / 17 Jan 2027, 11:59 PM PT) to show multi-agent coordination solely through shared memory, with full auditability.

## What It Does

* `BillAgent` creates bills, records customer preferences, and saves pay-day corrections.
* `StockAgent` recalls item bills from shared memory and flags low stock with a per-item regular-customer reserve.
* `ReminderAgent` recalls the latest bill and latest correction (`ts=` embedded in text), holds early reminders, and sends the right ₹ amount and delivery window on pay day.
* Every `remember()` (`memory_add`) and `recall()` (`memory_search` with `agent_id`) records a `MemoryOp` trace showing caller → writer handoffs, matched `#seq` IDs, backend (`local` vs `meko`), and elapsed ms.
* Hardened stdlib HTTP server: CSP (`script-src 'self'`, `style-src 'self'`, `frame-ancestors 'none'`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, COOP/CORP, conditional HSTS, sliding-window rate limiting (`429`), strict `Origin` + `application/json` checks (`403`/`415`), token redaction, and endpoint/datapack validation.
* Zero external packages: Python standard library only + vanilla HTML/CSS/JS neo-brutalist warm cream graph-paper UI (`shop_memory/static/`).

## Key Docs

* [`DEMO.md`](DEMO.md) — Exact judge click-by-click walkthrough (expected outputs, honest local labels, missing Meko key note)
* [`SUBMISSION.md`](SUBMISSION.md) — ContextCon submission draft, rubric mapping, Render settings & honest limits
* [`render.yaml`](render.yaml) — One-click Render deployment Blueprint
* [`CAPTAIN.md`](CAPTAIN.md) — Judge criteria & weights, tested gap audit, task tracker
* [`docs/demo-script.md`](docs/demo-script.md) — **~3 min 45 sec** live demo script (<5 min)
* [`docs/offline-proof.md`](docs/offline-proof.md) — Verified offline output, live HTTP 401 probe, exact Meko blocker
* [`docs/meko-notes.md`](docs/meko-notes.md) — Official Meko docs notes (26 Dec 2026)

## Limits & Honesty

* 35/35 offline tests pass (20 agent/Meko boundary tests + 15 web UI/API/security tests).
* `MekoMemory` has been tested against stubbed MCP JSON/SSE replies and error envelopes, **not yet** against a live Meko API key + datapack.
* Agent logic is deterministic Python tailored to the shop scenario (no LLM calls).
* No live Render URL is provisioned yet (`render.yaml` is ready for deploy).
* No screenshots are committed in git.

## Licence

MIT. See [`LICENSE`](LICENSE).

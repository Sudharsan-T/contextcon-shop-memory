# CAPTAIN.md — ContextCon Rework Plan

**Repo:** `Sudharsan-T/contextcon-shop-memory` (`/home/rookiie/Projects/contextcon-shop-memory`)  
**Deadline:** 18 Jan 2027, 1:29 PM IST (17 Jan 2027, 11:59 PM PT)  
**Target Demo:** < 5 minutes (~3 min 45 sec scripted)  
**Current Blocker:** Live Meko credentials not provisioned (`MEKO_API_KEY`, `MEKO_DATAPACK_ID` absent; endpoints return HTTP 401 reachable).  
**Mode:** Single-repo Captain rework (no Capy/crew infra used). Every task runs: `task -> acceptance -> commit+push -> evidence -> next`.

---

## 1. ContextCon Judging Criteria & Weights

Source: HackerEarth ContextCon ("Remember Everything") challenge details (checked 28 Dec 2026).

| Criterion | Weight | What judges look for | Prize / Track leverage |
|---|---:|---|---|
| **Use of Meko** | **30%** | Meko as core shared context/memory layer over MCP (`memory_add`, `memory_search`, shared `datapack_id`, `agent_id` attribution) | **Best Use of Shared Memory ($1,000)** |
| **Impact & Usefulness** | **25%** | Practical, believable real-world problem and clear utility | Small-shop bill / stock / reminder errors |
| **Technical Execution** | **20%** | Clean architecture, robustness, honest error handling, reproducible tests | Zero-dep stdlib Python, 100% test pass |
| **Innovation** | **15%** | Original approach to multi-agent coordination, decision tracing, portable text-embedded facts | Auditability / Traceability open track |
| **Presentation** | **10%** | Clear README quickstart, SUBMISSION.md, crisp <5 min demo video/story | One-click golden flow + warm editorial UI |

---

## 2. Baseline Tested Gap (Before Rework — Commit `2961961`)

Freshly verified on 28 Dec 2026 IST:

| Check | Status | Evidence |
|---|---|---|
| CLI demo (`python3 -m shop_memory.demo`) | **Works** | Runs offline in `0.121s`, prints 6 records + honest `local store` line |
| Unit & web tests (`python3 -m unittest discover -s tests -v`) | **Works** | `Ran 25 tests in 4.601s — OK` |
| Syntax (`py_compile` + `node --check`) | **Works** | Exit 0 |
| Meko MCP endpoint (`https://mcp.mekodata.ai/mcp`) | **Reachable (auth gate)** | `HTTP 401` in `1.30s` |
| Meko REST endpoint (`https://api.mekodata.ai/api/v1/datapacks`) | **Reachable (auth gate)** | `HTTP 401` in `1.30s` |
| Live Meko credentials (`MEKO_API_KEY`, `MEKO_DATAPACK_ID`) | **Blocked** | Neither env var set; no `.env` file present |
| **Cross-agent retrieval evidence (write + READ trace)** | **MISSING (HIGH RISK)** | App only showed written memories (`bill`, `preference`, `stock_alert`, `decision`). Judges could NOT see `recall` / `memory_search` queries, matched `#seq` IDs, caller → writer handoffs (`stock_agent ← bill_agent`), or `memory_add`/`memory_search` mapping |
| **`MekoMemory.recall()` `agent_id` attribution** | **Gap** | Sent `query`, `limit`, `datapack_id`, but omitted `agent_id` (Meko MCP audit logs default to `meko_agent`) |
| **Hardcoded pronoun in `ReminderAgent`** | **Minor bug** | `"Asking early will only annoy him."` even for non-male customers like Priya |
| **`SUBMISSION.md`** | **MISSING** | No submission pack aligned to judge rubric |
| **Judge 30s Quickstart in `README.md`** | **Weak** | Setup instructions exist, but no top-level 30s golden-flow judge quickstart + blocker callout |
| **Browser desktop (1280×800) & mobile (390×844) verification** | **Not yet evidenced** | No recorded responsive/overflow/timing check in repo |

---

## 3. Scope Guardrails (DO / DO NOT / DROP)

### DO
- Expose real **memory operation & cross-agent retrieval trace** (`remember`/`recall` mapped honestly to `memory_add`/`memory_search`, caller → writer handoffs, matched `#seq` IDs, elapsed ms) in CLI, API, and Web UI.
- Pass `agent_id` on `MekoMemory.recall()` so Meko Cloud audit logs show *which* agent queried.
- Keep **honest fallback** crystal clear: `LocalMemory` explicitly states no Meko call was made; `MekoMemory` raises on missing keys or MCP `error`/`isError`.
- Keep warm-paper editorial palette (**zero purple/blue/indigo/violet/gradients**) and verify desktop + mobile (390×844) responsiveness and golden flow **<30s**.
- Ship crisp **30s Judge Quickstart** (`README.md`), **`SUBMISSION.md`**, and updated **<5 min `docs/demo-script.md`** + **`docs/offline-proof.md`**.
- Fix tiny pronoun bug (`him` → `them`) in `ReminderAgent`.

### DO NOT
- Do **not** fake, mock, or disguise `LocalMemory` as live Meko traffic.
- Do **not** add API-key input fields to the browser UI (keys remain env-only).
- Do **not** introduce external dependencies, build steps, databases, or LLM wrappers.
- Do **not** change existing core Ravi & rice math or break existing API/module contracts.

### DROP (Explicitly Out of Scope for 18 Jan 2027)
- Auth/login, multi-tenant shop accounts, persistence DB beyond Meko/in-process store.
- LLM/chat integration (deterministic rules keep the shared-memory story testable and instant).
- Voice/WhatsApp integration, charts, exports, billing PDFs, extra CRUD tabs.
- Automated screenshot galleries in git (we verify live in browser and report exact metrics).

---

## 4. The Demo Moment (10-Second "Aha!")

> Click **Run Ravi story** → open the **Retrieval & Handoff Trace** panel directly below/beside the Memory Board → point at two lines:
> 1. `stock_agent` called `recall("rice bill qty")` (`memory_search` equivalent) and pulled **#1 written by `bill_agent`** — without `BillAgent` ever calling `StockAgent`.
> 2. `reminder_agent` called `recall("Ravi bill preference due pay_day")` and pulled **#1, #2, and #3 (`Correction.`) written by `bill_agent`** → held Thursday's reminder, then sent Friday's ₹200 evening reminder.

That single 10-second moment proves **shared memory**, **conflict/correction resolution via timestamped portable facts**, **cross-agent isolation**, and **full auditability**.

---

## 5. Task Board & Acceptance Criteria

| # | Task | Ties To | Acceptance Criteria | Status |
|---|---|---|---|---|
| T1 | Create `CAPTAIN.md` plan | Deadline + rubric | Official weights, tested gap, DO/DO NOT/DROP, demo moment, blocker recorded; committed & pushed | **Done (`e542cb2`)** |
| T2 | Add `MemoryOp` write/read trace + `agent_id` on `recall` + CLI retrieval section + `them` pronoun fix | **Use of Meko (30%)**, **Innovation (15%)**, **Tech (20%)** | `ops()` logs every `remember`/`recall` with caller, `mcp_tool`, `backend`, `matched_seqs`, `source_agents`, `elapsed_ms`; `MekoMemory.recall()` sends `agent_id` when given; CLI prints retrieval evidence; all tests pass | **Done (`a8479db`)** |
| T3 | Expose `trace` in web API + visible **Retrieval & Handoff Trace** panel + Demo Moment callout | **Use of Meko (30%)**, **Presentation (10%)**, Demo <5m | `/api/state`, `/api/demo`, `/api/search` return `trace`; UI renders clickable `#seq` handoffs with honest `LOCAL`/`MEKO MCP` labels; warm-paper palette guard passes; tests pass | **Done (`79c1d97`)** |
| T4 | Live desktop (1280×800) & mobile (390×844) verification + fix any real layout/overflow issues | Responsive/mobile, Golden flow <30s | Zero console/page errors, zero horizontal overflow on desktop & 390px mobile, golden flow completes <30s, modal + search + trace links work | **Done (`59bdfd1`)** |
| T5 | Judge Quickstart `README.md`, `SUBMISSION.md`, update `docs/demo-script.md` & `docs/offline-proof.md` | **Presentation (10%)**, **Impact (25%)** | Exact commands, counts, blocker, honest fallback, rubric mapping, <5min script all verified against live runs; committed & pushed | **Done (`d9f3a68`)** |
| T6 | Final tracker update in `CAPTAIN.md` + final clean status check | Tracker | Final scores, matrix, SHAs, test counts, demo status, exact Meko blocker recorded; clean push | **Done (this commit)** |

---

## 6. Meko Blocker (Exact)

- **Observed:** `POST https://mcp.mekodata.ai/mcp` → `HTTP 401` (1.30s); `GET https://api.mekodata.ai/api/v1/datapacks` → `HTTP 401` (1.30s).
- **Missing:** `MEKO_API_KEY` (`mko_tkn_...` from Meko Cloud `Settings > API Keys`) and `MEKO_DATAPACK_ID` (one shop datapack ID).
- **Owner action required (before 18 Jan 2027, 1:29 PM IST):** Provision account + datapack + API key, export both env vars locally (never commit), run `python3 -m shop_memory.demo` and `python3 -m shop_memory.web`, save one real MCP trace for the final submission & <5 min video.
- **Zero-fake rule:** Until those env vars exist, every UI and CLI surface stays on `LocalMemory` and explicitly states `Meko is not connected. No Meko call was made.`

---

## 7. Final Self-Score Matrix (Honest, Offline)

| Criterion | Weight | Score | Notes |
|---|---:|---:|---|
| Use of Meko | 30% | **22 / 30** | Real MCP adapter + `agent_id` on `memory_search` + visible Retrieval & Handoff Trace + HTTP 401 probe. **-8 pts strictly for absent live creds.** |
| Impact & Usefulness | 25% | **22 / 25** | Clear small-shop problem, ₹ math, correction override, per-item reserve, customer isolation. |
| Technical Execution | 20% | **19 / 20** | Zero deps, 26/26 tests pass, thread-safe server, 2 live UI bugs found & fixed, desktop + mobile verified. |
| Innovation | 15% | **13 / 15** | Portable `ts=` text facts + full cross-agent read/write audit trace linking reader → writer `#seq`. |
| Presentation | 10% | **9 / 10** | Warm-paper UI (zero purple/blue/gradients), 36 ms golden flow, 30s quickstart, `SUBMISSION.md`, ~3:45 script (**-1 pt until video recorded**). |
| **Total** | **100%** | **85 / 100** | Projected **~91–93 / 100** once live Meko trace + <5 min video are recorded. |

---

## 8. Progress Log & Tracker

| Task | Commit SHA | Evidence | Notes |
|---|---|---|---|
| T1 (`CAPTAIN.md`) | `e542cb2` | Baseline 25/25 tests OK, CLI 0.121s, MCP/REST 401 | Initial rework plan committed & pushed |
| T2 (Retrieval trace + `agent_id`) | `a8479db` | 26/26 tests OK, CLI prints Retrieval evidence (`bill_agent` → `stock_agent`, `reminder_agent`) | Also fixed `"him"` → `"them"` |
| T3 (Web Trace panel + API) | `79c1d97` | 26/26 tests OK, warm-paper guard green, clickable `#seq` chips (44px) | Honest `LOCAL`/`MEKO MCP` badges |
| T4 (Desktop/Mobile check + bug fixes) | `59bdfd1` | Desktop 1280×800 golden flow **36 ms**, Mobile 390×844 `overflow: false`, 0 console errors | Fixed pre-existing `.filter-chip` scope + `searchResults.length` null crash; deduped Demo Moment |
| T5 (`SUBMISSION.md`, `README.md`, docs) | `d9f3a68` | `missing_links: []`, exact verified outputs & counts | 30s Judge Quickstart + ~3:45 demo script |
| T6 (Final tracker) | HEAD | Clean push to `origin/main` | Ready for owner Meko creds + video capture |

> **Tracker note:** No external Linear/GitHub issue tracker was linked in this workspace; `CAPTAIN.md` serves as the repo-local rework tracker.


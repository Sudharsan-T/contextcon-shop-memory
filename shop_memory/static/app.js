(() => {
  "use strict";

  const state = {
    backend: "local",
    status: "",
    missingEnv: [],
    resettable: true,
    endpoints: {
      mcp: "https://mcp.mekodata.ai/mcp",
      rest: "https://api.mekodata.ai/api/v1",
    },
    records: [],
    trace: [],
    traceFilter: "all",
    summary: {
      total_records: 0,
      by_kind: {},
      by_agent: {},
      customers: [],
      stock_alerts: [],
      decisions: [],
    },
    loading: true,
    filterKind: "all",
    filterAgent: "all",
    searchQuery: "",
    searchResults: null,
    searchPending: false,
    pendingRecords: [],
    vizMode: "story",
    vizStep: 0,
  };

  const STORY_STEPS = [
    {
      num: "01",
      shortTitle: "Bill saved",
      shortSub: "bill_agent",
      kind: "bill",
      kindLabel: "Bill + Preference",
      badgeClass: "badge--mint",
      tool: "remember() · preview",
      leftRole: "Writer agent",
      leftName: "bill_agent",
      leftTag: "create_bill()",
      pipeOp: "remember()",
      pipeArrow: "→",
      hubSeq: "#1, #2",
      pipeRightOp: "portable facts",
      pipeRightArrow: "→",
      rightRole: "Outcome",
      rightName: "Bill stored",
      rightTag: "₹300 · ₹200 due",
      title: "Ravi buys 5 rice on a Thursday promise",
      body: "BillAgent saves a bill (#1) and a customer preference (#2) into shared memory. Plain-text key=value facts stay identical in LocalMemory and Meko Cloud MCP.",
      targetSeq: 1,
    },
    {
      num: "02",
      shortTitle: "Correction",
      shortSub: "bill_agent",
      kind: "preference",
      kindLabel: "Correction",
      badgeClass: "badge--peach",
      tool: "remember() · preview",
      leftRole: "Writer agent",
      leftName: "bill_agent",
      leftTag: "correct_pay_day()",
      pipeOp: "remember()",
      pipeArrow: "→",
      hubSeq: "#3",
      pipeRightOp: "newer ts=",
      pipeRightArrow: "→",
      rightRole: "Override",
      rightName: "Pay day → Fri",
      rightTag: "ts= wins",
      title: "Ravi updates salary day to Friday",
      body: "Instead of mutating history, BillAgent appends a timestamped correction (#3). Any reader sorting by ts= automatically prefers Friday over Thursday.",
      targetSeq: 3,
    },
    {
      num: "03",
      shortTitle: "Stock read",
      shortSub: "stock_agent",
      kind: "stock_alert",
      kindLabel: "Cross-agent read",
      badgeClass: "badge--coral",
      tool: "recall() · preview",
      leftRole: "Reader agent",
      leftName: "stock_agent",
      leftTag: "check_stock('rice')",
      pipeOp: "recall()",
      pipeArrow: "←",
      hubSeq: "#1",
      pipeRightOp: "8 left ≤ 10",
      pipeRightArrow: "→",
      rightRole: "Outcome",
      rightName: "Alert saved",
      rightTag: "Reserve 5",
      title: "StockAgent learns rice demand from #1",
      body: "Without BillAgent ever calling StockAgent, StockAgent queries shared memory, sees 5 rice sold to Ravi, flags low stock (8 left), and reserves 5 units (#4).",
      targetSeq: 4,
    },
    {
      num: "04",
      shortTitle: "Thu hold",
      shortSub: "reminder_agent",
      kind: "decision",
      kindLabel: "Held early",
      badgeClass: "badge--peach",
      tool: "recall() · preview",
      leftRole: "Reader agent",
      leftName: "reminder_agent",
      leftTag: "remind('Ravi','Thu')",
      pipeOp: "recall()",
      pipeArrow: "←",
      hubSeq: "#1, #2, #3",
      pipeRightOp: "Thu ≠ Fri",
      pipeRightArrow: "→",
      rightRole: "Decision",
      rightName: "Hold nudge",
      rightTag: "sent=false",
      title: "Thursday check holds the reminder",
      body: "ReminderAgent recalls #1, #2, and correction #3. Because today (Thursday) does not match Friday, it holds the ₹200 reminder and records decision #5.",
      targetSeq: 5,
    },
    {
      num: "05",
      shortTitle: "Fri send",
      shortSub: "reminder_agent",
      kind: "decision",
      kindLabel: "Sent on day",
      badgeClass: "badge--sent",
      tool: "recall() · preview",
      leftRole: "Reader agent",
      leftName: "reminder_agent",
      leftTag: "remind('Ravi','Fri')",
      pipeOp: "recall()",
      pipeArrow: "←",
      hubSeq: "#1, #2, #3",
      pipeRightOp: "Fri == Fri",
      pipeRightArrow: "→",
      rightRole: "Decision",
      rightName: "Send ₹200",
      rightTag: "evening delivery",
      title: "Friday sends the right ₹200 reminder",
      body: "On Friday, ReminderAgent reads the exact same shared facts, matches the corrected pay day and evening preference, sends the nudge, and logs decision #6.",
      targetSeq: 6,
    },
    {
      num: "06",
      shortTitle: "Audit proof",
      shortSub: "trace log",
      kind: "decision",
      kindLabel: "Verified handoff",
      badgeClass: "badge--yellow",
      tool: "ops() · preview",
      leftRole: "Audited flow",
      leftName: "3 agents",
      leftTag: "0 direct calls",
      pipeOp: "read + write",
      pipeArrow: "⇄",
      hubSeq: "#1–#6",
      pipeRightOp: "no fake trace",
      pipeRightArrow: "→",
      rightRole: "Proof",
      rightName: "Full trace",
      rightTag: "LOCAL until keys set",
      title: "Every handoff is inspectable and honest",
      body: "Inspect matched #seq chips, caller ← writer handoffs, and elapsed ms in the trace panel below. Export MEKO_API_KEY and MEKO_DATAPACK_ID to run the same graph on Meko Cloud.",
      targetSeq: 1,
    },
  ];

  let searchDebounceTimer = null;
  let searchAbortController = null;
  let lastDialogTrigger = null;
  let optimisticCounter = 0;

  const els = {
    backendPill: document.getElementById("backend-pill"),
    backendPillLabel: document.getElementById("backend-pill-label"),
    statusBanner: document.getElementById("status-banner"),
    statusBannerText: document.getElementById("status-banner-text"),
    globalError: document.getElementById("global-error"),
    globalErrorText: document.getElementById("global-error-text"),
    retryStateBtn: document.getElementById("retry-state-btn"),

    metricTotal: document.getElementById("metric-total"),
    metricBills: document.getElementById("metric-bills"),
    metricPrefs: document.getElementById("metric-prefs"),
    metricAlerts: document.getElementById("metric-alerts"),
    metricDecisions: document.getElementById("metric-decisions"),

    agentCountBill: document.getElementById("agent-count-bill"),
    agentCountStock: document.getElementById("agent-count-stock"),
    agentCountReminder: document.getElementById("agent-count-reminder"),
    flowBackendLabel: document.getElementById("flow-backend-label"),

    runDemoBtn: document.getElementById("run-demo-btn"),
    emptyDemoBtn: document.getElementById("empty-demo-btn"),
    resetBtn: document.getElementById("reset-btn"),
    confirmResetBtn: document.getElementById("confirm-reset-btn"),

    tabs: Array.from(document.querySelectorAll('[role="tab"]')),
    panels: Array.from(document.querySelectorAll('[role="tabpanel"]')),

    billForm: document.getElementById("panel-bill"),
    billPreview: document.getElementById("bill-preview"),
    billError: document.getElementById("bill-error"),

    corrForm: document.getElementById("panel-correction"),
    corrError: document.getElementById("correction-error"),

    stockForm: document.getElementById("panel-stock"),
    stockError: document.getElementById("stock-error"),

    remindForm: document.getElementById("panel-remind"),
    remindError: document.getElementById("remind-error"),

    resultCard: document.getElementById("action-result-card"),
    resultHeading: document.getElementById("result-heading"),
    resultSummary: document.getElementById("result-summary"),
    resultJson: document.getElementById("result-json"),
    dismissResultBtn: document.getElementById("dismiss-result-btn"),

    searchForm: document.getElementById("search-form"),
    searchInput: document.getElementById("search-input"),
    clearSearchBtn: document.getElementById("clear-search-btn"),
    searchBanner: document.getElementById("search-banner"),
    searchBannerText: document.getElementById("search-banner-text"),
    searchBannerClear: document.getElementById("search-banner-clear"),

    filterChips: Array.from(document.querySelectorAll(".filter-chip[data-kind]")),
    agentFilter: document.getElementById("agent-filter"),

    boardLoading: document.getElementById("board-loading"),
    boardEmpty: document.getElementById("board-empty"),
    emptyTitle: document.getElementById("empty-title"),
    emptyText: document.getElementById("empty-text"),
    emptyResetFiltersBtn: document.getElementById("empty-reset-filters-btn"),
    memoryGrid: document.getElementById("memory-grid"),

    snapshotCustomers: document.getElementById("snapshot-customers"),
    snapshotAlerts: document.getElementById("snapshot-alerts"),
    snapshotDecisions: document.getElementById("snapshot-decisions"),

    traceSubtitle: document.getElementById("trace-subtitle"),
    traceCounts: document.getElementById("trace-counts"),
    traceFilterChips: Array.from(document.querySelectorAll("[data-trace-filter]")),
    demoMomentCallout: document.getElementById("demo-moment-callout"),
    demoMomentText: document.getElementById("demo-moment-text"),
    traceEmpty: document.getElementById("trace-empty"),
    traceList: document.getElementById("trace-list"),

    vizModeBtns: Array.from(document.querySelectorAll("[data-viz-mode]")),
    vizLiveCount: document.getElementById("viz-live-count"),
    vizStatusChip: document.getElementById("viz-status-chip"),
    vizStepper: document.getElementById("viz-stepper"),
    vizLeftRole: document.getElementById("viz-left-role"),
    vizLeftName: document.getElementById("viz-left-name"),
    vizLeftTag: document.getElementById("viz-left-tag"),
    vizPipeOp: document.getElementById("viz-pipe-op"),
    vizPipeArrow: document.getElementById("viz-pipe-arrow"),
    vizHubTitle: document.getElementById("viz-hub-title"),
    vizHubSeq: document.getElementById("viz-hub-seq"),
    vizPipeRightOp: document.getElementById("viz-pipe-right-op"),
    vizPipeRightArrow: document.getElementById("viz-pipe-right-arrow"),
    vizRightRole: document.getElementById("viz-right-role"),
    vizRightName: document.getElementById("viz-right-name"),
    vizRightTag: document.getElementById("viz-right-tag"),
    vizStepBadge: document.getElementById("viz-step-badge"),
    vizCaptionKind: document.getElementById("viz-caption-kind"),
    vizCaptionTool: document.getElementById("viz-caption-tool"),
    vizCaptionTitle: document.getElementById("viz-caption-title"),
    vizCaptionBody: document.getElementById("viz-caption-body"),
    vizPrevBtn: document.getElementById("viz-prev-btn"),
    vizNextBtn: document.getElementById("viz-next-btn"),
    vizRunLiveBtn: document.getElementById("viz-run-live-btn"),
    vizInspectBtn: document.getElementById("viz-inspect-btn"),

    recordDialog: document.getElementById("record-dialog"),
    recordDialogMeta: document.getElementById("record-dialog-meta"),
    recordDialogTitle: document.getElementById("record-dialog-title"),
    recordDialogBadges: document.getElementById("record-dialog-badges"),
    recordDialogClean: document.getElementById("record-dialog-clean"),
    recordDialogFacts: document.getElementById("record-dialog-facts"),
    recordDialogRaw: document.getElementById("record-dialog-raw"),

    backendDialog: document.getElementById("backend-dialog"),
    backendDialogBox: document.getElementById("backend-dialog-status-box"),
    backendDialogMode: document.getElementById("backend-dialog-mode"),
    backendDialogStatus: document.getElementById("backend-dialog-status"),
    backendMissingEnv: document.getElementById("backend-missing-env"),
    endpointMcp: document.getElementById("endpoint-mcp"),
    endpointRest: document.getElementById("endpoint-rest"),

    resetDialog: document.getElementById("reset-dialog"),
    copyMekoCmdBtn: document.getElementById("copy-meko-cmd-btn"),
    mekoSetupCmd: document.getElementById("meko-setup-cmd"),
    toastRegion: document.getElementById("toast-region"),
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function showToast(message, tone = "default") {
    const toast = el("div", "toast", message);
    if (tone === "error") toast.classList.add("toast--error");
    if (tone === "amber") toast.classList.add("toast--amber");
    els.toastRegion.appendChild(toast);
    window.setTimeout(() => {
      toast.remove();
    }, 3600);
  }

  function setButtonBusy(button, busy, busyLabel) {
    if (!button) return;
    if (busy) {
      if (!button.dataset.originalLabel) {
        button.dataset.originalLabel = button.textContent.trim();
      }
      button.disabled = true;
      button.textContent = "";
      button.appendChild(el("span", "btn-spinner"));
      button.appendChild(document.createTextNode(busyLabel || "Working…"));
    } else {
      button.disabled = false;
      if (button.dataset.originalLabel) {
        button.textContent = button.dataset.originalLabel;
        delete button.dataset.originalLabel;
      }
    }
  }

  async function api(path, options = {}) {
    const callerSignal = options.signal;
    const timeoutController = new AbortController();
    let timedOut = false;
    const timer = window.setTimeout(() => {
      timedOut = true;
      timeoutController.abort();
    }, 25000);
    const onCallerAbort = () => timeoutController.abort();
    if (callerSignal) {
      if (callerSignal.aborted) {
        window.clearTimeout(timer);
        const abortErr = new Error("Aborted");
        abortErr.name = "AbortError";
        throw abortErr;
      }
      callerSignal.addEventListener("abort", onCallerAbort, { once: true });
    }
    try {
      const response = await fetch(path, {
        ...options,
        signal: timeoutController.signal,
        headers: {
          "Content-Type": "application/json",
          ...(options.headers || {}),
        },
      });
      let payload = {};
      try {
        payload = await response.json();
      } catch {
        payload = {};
      }
      if (!response.ok) {
        throw new Error(payload.error || `Request failed (${response.status}).`);
      }
      return payload;
    } catch (err) {
      if (timedOut) {
        throw new Error("Server took too long to respond (if hosted on a free tier, it may be waking up). Try again.");
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
      if (callerSignal) {
        callerSignal.removeEventListener("abort", onCallerAbort);
      }
    }
  }

  function openModal(dialog, trigger) {
    lastDialogTrigger = trigger || document.activeElement;
    if (dialog && typeof dialog.showModal === "function" && !dialog.open) {
      dialog.showModal();
    }
  }

  function addOptimisticRecord(agent, kind, text, facts = {}) {
    optimisticCounter += 1;
    const tempId = `pending-${optimisticCounter}`;
    state.pendingRecords.push({
      tempId,
      seq: "…",
      agent,
      kind,
      clean_text: text,
      raw_text: text,
      facts,
      pending: true,
    });
    renderAll();
    return tempId;
  }

  function removeOptimisticRecord(tempId) {
    state.pendingRecords = state.pendingRecords.filter((rec) => rec.tempId !== tempId);
    renderAll();
  }

  function setFormInvalid(form, message, errorEl) {
    errorEl.textContent = message;
    errorEl.hidden = false;
    const lower = message.toLowerCase();
    const fields = Array.from(form.querySelectorAll("input, select"));
    let firstInvalid = null;
    for (const field of fields) {
      const name = (field.name || "").replace("_", " ");
      const matched =
        (lower.includes("customer") && name === "customer") ||
        (lower.includes("item") && name === "item") ||
        (lower.includes("quantity") && name === "qty") ||
        (lower.includes("price") && name === "price each") ||
        (lower.includes("paid") && name === "paid") ||
        (lower.includes("stock left") && name === "stock left") ||
        (lower.includes("threshold") && name === "low at") ||
        (lower.includes("pay day") && (name === "pay day" || name === "new day")) ||
        (lower.includes("today") && name === "today") ||
        (lower.includes("delivery") && name === "delivery");
      if (matched) {
        field.setAttribute("aria-invalid", "true");
        if (!firstInvalid) firstInvalid = field;
      }
    }
    if (!firstInvalid && fields.length > 0) {
      firstInvalid = fields[0];
    }
    if (firstInvalid && typeof firstInvalid.focus === "function") {
      firstInvalid.focus();
    }
  }

  function clearFormInvalid(form, errorEl) {
    errorEl.hidden = true;
    form.querySelectorAll('[aria-invalid="true"]').forEach((node) => {
      node.removeAttribute("aria-invalid");
    });
  }

  function applyServerState(next) {
    state.backend = next.backend || "local";
    state.status = next.status || "";
    state.missingEnv = Array.isArray(next.missing_env) ? next.missing_env : [];
    state.resettable = Boolean(next.resettable);
    if (next.endpoints) state.endpoints = next.endpoints;
    state.records = Array.isArray(next.records) ? next.records : [];
    state.trace = Array.isArray(next.trace) ? next.trace : [];
    state.pendingRecords = [];
    state.summary = next.summary || state.summary;
    state.loading = false;
    els.globalError.hidden = true;
    renderAll();
  }

  async function loadState() {
    state.loading = true;
    renderBoard();
    try {
      const next = await api("/api/state");
      applyServerState(next);
    } catch (err) {
      state.loading = false;
      els.globalError.hidden = false;
      els.globalErrorText.textContent = err.message;
      renderBoard();
    }
  }

  function kindLabel(kind) {
    switch (kind) {
      case "bill":
        return "Bill";
      case "preference":
        return "Preference";
      case "stock_alert":
        return "Stock alert";
      case "decision":
        return "Decision";
      default:
        return kind || "Memory";
    }
  }

  function formatMissingEnvNote() {
    if (state.backend === "meko") return "";
    if (state.missingEnv.length === 0) return "";
    return `Missing ${state.missingEnv.join(" and ")}`;
  }

  function renderHeaderAndMetrics() {
    const isMeko = state.backend === "meko";
    const missingNote = formatMissingEnvNote();
    els.backendPillLabel.textContent = isMeko ? "Meko MCP" : "Local memory";
    els.backendPill.classList.toggle("status-pill--meko", isMeko);
    els.backendPill.classList.toggle("status-pill--local", !isMeko);

    els.statusBanner.classList.toggle("status-banner--meko", isMeko);
    if (isMeko) {
      els.statusBannerText.textContent = state.status
        ? `Memory: ${state.status}`
        : "Memory: Meko MCP backend active.";
    } else if (missingNote) {
      els.statusBannerText.textContent = `Memory: local memory (in-process). Meko is not connected (${missingNote}). No Meko call was made.`;
    } else {
      els.statusBannerText.textContent = state.status
        ? `Memory: ${state.status}`
        : "Memory: local memory (in-process). Meko is not connected. No Meko call was made.";
    }

    els.backendDialogBox.classList.toggle("callout-box--meko", isMeko);
    els.backendDialogMode.textContent = isMeko ? "Meko Cloud MCP" : "Local memory (in-process)";
    els.backendDialogStatus.textContent = state.status || "No status reported.";
    if (els.backendMissingEnv) {
      els.backendMissingEnv.textContent = isMeko
        ? "None (MEKO_API_KEY and MEKO_DATAPACK_ID are set)"
        : state.missingEnv.length > 0
        ? state.missingEnv.join(", ")
        : "MEKO_API_KEY / MEKO_DATAPACK_ID not active in this LocalMemory session";
    }
    els.endpointMcp.textContent = state.endpoints.mcp;
    els.endpointRest.textContent = state.endpoints.rest;

    els.flowBackendLabel.textContent = isMeko ? "Meko MCP" : "Local memory";

    els.resetBtn.disabled = !state.resettable;
    els.resetBtn.title = state.resettable
      ? "Clear local in-process memory"
      : "Remote Meko datapacks cannot be wiped from this UI";

    const byKind = state.summary.by_kind || {};
    const pendingByKind = {};
    const pendingByAgent = {};
    for (const p of state.pendingRecords) {
      pendingByKind[p.kind] = (pendingByKind[p.kind] || 0) + 1;
      pendingByAgent[p.agent] = (pendingByAgent[p.agent] || 0) + 1;
    }
    els.metricTotal.textContent = String((state.summary.total_records || 0) + state.pendingRecords.length);
    els.metricBills.textContent = String((byKind.bill || 0) + (pendingByKind.bill || 0));
    els.metricPrefs.textContent = String((byKind.preference || 0) + (pendingByKind.preference || 0));
    els.metricAlerts.textContent = String((byKind.stock_alert || 0) + (pendingByKind.stock_alert || 0));
    els.metricDecisions.textContent = String((byKind.decision || 0) + (pendingByKind.decision || 0));

    const byAgent = state.summary.by_agent || {};
    const fmt = (n) => `${n} ${n === 1 ? "write" : "writes"}`;
    els.agentCountBill.textContent = fmt((byAgent.bill_agent || 0) + (pendingByAgent.bill_agent || 0));
    els.agentCountStock.textContent = fmt((byAgent.stock_agent || 0) + (pendingByAgent.stock_agent || 0));
    els.agentCountReminder.textContent = fmt(
      (byAgent.reminder_agent || 0) + (pendingByAgent.reminder_agent || 0)
    );
  }

  function getVisibleRecords() {
    const source =
      state.searchResults !== null
        ? state.searchResults
        : state.records.concat(state.pendingRecords);
    return source.filter((rec) => {
      if (state.filterKind !== "all" && rec.kind !== state.filterKind) return false;
      if (state.filterAgent !== "all" && rec.agent !== state.filterAgent) return false;
      return true;
    });
  }

  function renderBoard() {
    if (state.loading) {
      els.boardLoading.hidden = false;
      els.boardEmpty.hidden = true;
      els.memoryGrid.hidden = true;
      return;
    }

    els.boardLoading.hidden = true;

    const hasSearch = state.searchResults !== null || state.searchPending;
    els.searchBanner.hidden = !hasSearch;
    els.clearSearchBtn.hidden = !hasSearch && !els.searchInput.value.trim();
    if (state.searchPending) {
      els.searchBannerText.textContent = `Searching shared memory for “${state.searchQuery}”…`;
    } else if (state.searchResults !== null) {
      els.searchBannerText.textContent = `Showing ${state.searchResults.length} recall ${
        state.searchResults.length === 1 ? "match" : "matches"
      } for “${state.searchQuery}”`;
    }

    const visible = getVisibleRecords();
    const hasActiveFilters = state.filterKind !== "all" || state.filterAgent !== "all" || hasSearch;

    if (visible.length === 0) {
      els.memoryGrid.textContent = "";
      els.memoryGrid.hidden = true;
      els.boardEmpty.hidden = false;
      if (state.searchPending) {
        els.emptyTitle.textContent = `Searching for “${state.searchQuery}”…`;
        els.emptyText.textContent = "Querying shared memory via recall().";
        els.emptyDemoBtn.hidden = true;
        els.emptyResetFiltersBtn.hidden = true;
      } else if (hasSearch && Array.isArray(state.searchResults) && state.searchResults.length === 0) {
        els.emptyTitle.textContent = `No matches for “${state.searchQuery}”`;
        els.emptyText.textContent =
          "Try searching for a customer name (Ravi), item (rice), or keyword (Friday, bill, preference).";
        els.emptyDemoBtn.hidden = true;
        els.emptyResetFiltersBtn.hidden = false;
        els.emptyResetFiltersBtn.textContent = "Clear search";
      } else if (hasActiveFilters && state.records.length > 0) {
        els.emptyTitle.textContent = "No memories match the active filters";
        els.emptyText.textContent = "Clear your kind or agent filter to view the full shared trace.";
        els.emptyDemoBtn.hidden = true;
        els.emptyResetFiltersBtn.hidden = false;
        els.emptyResetFiltersBtn.textContent = "Reset filters";
      } else {
        els.emptyTitle.textContent = "No memories recorded yet";
        els.emptyText.textContent =
          "Save a bill on the left or run the Ravi & rice walkthrough to see all three agents coordinate through one shared store.";
        els.emptyDemoBtn.hidden = false;
        els.emptyResetFiltersBtn.hidden = true;
      }
      return;
    }

    els.boardEmpty.hidden = true;
    els.memoryGrid.hidden = false;
    els.memoryGrid.textContent = "";

    for (const rec of visible) {
      els.memoryGrid.appendChild(buildMemoryCard(rec));
    }
  }

  function buildMemoryCard(rec) {
    const card = el("button", "memory-card");
    card.type = "button";
    card.setAttribute("role", "listitem");
    card.classList.add(`memory-card--${rec.kind}`);
    if (rec.pending) {
      card.classList.add("memory-card--pending");
      card.setAttribute("aria-busy", "true");
      card.disabled = true;
    }

    const facts = rec.facts || {};
    if (rec.kind === "decision") {
      if (String(facts.sent).toLowerCase() === "true") {
        card.classList.add("memory-card--decision-sent");
      } else if (Number(facts.due) > 0) {
        card.classList.add("memory-card--decision-held");
      }
    }

    const top = el("div", "card-top");
    const badges = el("div", "card-badges");
    badges.appendChild(el("span", `badge badge--${rec.kind}`, kindLabel(rec.kind)));
    if (rec.pending) {
      badges.appendChild(el("span", "badge badge--held", "Saving…"));
    }

    if (rec.kind === "preference" && rec.clean_text.startsWith("Correction.")) {
      badges.appendChild(el("span", "badge badge--held", "Correction"));
    } else if (rec.kind === "decision") {
      const sent = String(facts.sent).toLowerCase() === "true";
      const due = Number(facts.due || 0);
      if (sent) {
        badges.appendChild(el("span", "badge badge--sent", "Sent"));
      } else if (due > 0) {
        badges.appendChild(el("span", "badge badge--held", "Held"));
      } else {
        badges.appendChild(el("span", "badge badge--neutral", "No nudge"));
      }
    }

    top.appendChild(badges);
    top.appendChild(el("span", "seq-stamp", `#${rec.seq}`));

    const text = el("p", "card-text", rec.clean_text);

    const factsWrap = el("div", "card-facts");
    const displayOrder = [
      "customer",
      "item",
      "qty",
      "total",
      "due",
      "pay_day",
      "today",
      "delivery",
      "stock_left",
      "sold",
      "reserve",
      "sent",
    ];
    for (const key of displayOrder) {
      if (facts[key] !== undefined && facts[key] !== "") {
        factsWrap.appendChild(el("span", "fact-chip", `${key}: ${facts[key]}`));
      }
    }

    const foot = el("div", "card-foot");
    foot.appendChild(el("span", "agent-name", rec.agent));
    foot.appendChild(el("span", "", "Inspect record →"));

    card.appendChild(top);
    card.appendChild(text);
    if (factsWrap.childElementCount > 0) card.appendChild(factsWrap);
    card.appendChild(foot);

    if (!rec.pending) {
      card.addEventListener("click", () => openRecordDialog(rec, card));
    }
    return card;
  }

  function renderSnapshot() {
    // Customers
    const customers = state.summary.customers || [];
    els.snapshotCustomers.textContent = "";
    if (customers.length === 0) {
      els.snapshotCustomers.appendChild(el("p", "muted-note", "No customer bills yet."));
    } else {
      for (const c of customers) {
        const item = el("div", "snapshot-item");
        const top = el("div", "snapshot-item-top");
        top.appendChild(el("strong", "", c.customer));
        if (c.corrected) {
          top.appendChild(el("span", "badge badge--held", "Pay day corrected"));
        } else if (c.due === 0) {
          top.appendChild(el("span", "badge badge--sent", "Paid"));
        } else if (c.due > 0) {
          top.appendChild(el("span", "badge badge--bill", `₹${c.due} due`));
        }
        item.appendChild(top);
        const parts = [];
        if (c.item) parts.push(`${c.qty || ""} ${c.item}`.trim());
        if (c.total !== null) parts.push(`Total ₹${c.total}`);
        if (c.pay_day) parts.push(`Pays ${c.pay_day}`);
        if (c.delivery) parts.push(`${c.delivery} delivery`);
        item.appendChild(el("p", "snapshot-meta", parts.join(" · ")));
        els.snapshotCustomers.appendChild(item);
      }
    }

    // Stock alerts
    const alerts = state.summary.stock_alerts || [];
    els.snapshotAlerts.textContent = "";
    if (alerts.length === 0) {
      els.snapshotAlerts.appendChild(el("p", "muted-note", "No low-stock alerts yet."));
    } else {
      for (const a of alerts) {
        const item = el("div", "snapshot-item");
        const top = el("div", "snapshot-item-top");
        top.appendChild(el("strong", "", a.item));
        top.appendChild(el("span", "badge badge--stock_alert", `${a.stock_left} left`));
        item.appendChild(top);
        item.appendChild(
          el(
            "p",
            "snapshot-meta",
            `Sold ${a.sold ?? 0} · Keep ${a.reserve ?? 0} aside for regular customer`
          )
        );
        els.snapshotAlerts.appendChild(item);
      }
    }

    // Reminder decisions
    const decisions = state.summary.decisions || [];
    els.snapshotDecisions.textContent = "";
    if (decisions.length === 0) {
      els.snapshotDecisions.appendChild(el("p", "muted-note", "No reminder decisions yet."));
    } else {
      for (const d of decisions.slice(0, 6)) {
        const item = el("div", "snapshot-item");
        const top = el("div", "snapshot-item-top");
        top.appendChild(el("strong", "", `${d.customer || "Customer"} · ${d.today || "Day"}`));
        if (d.sent) {
          top.appendChild(el("span", "badge badge--sent", "Sent"));
        } else if (d.due > 0) {
          top.appendChild(el("span", "badge badge--held", "Held"));
        } else {
          top.appendChild(el("span", "badge badge--neutral", "Skipped"));
        }
        item.appendChild(top);
        item.appendChild(el("p", "snapshot-meta", d.message));
        els.snapshotDecisions.appendChild(item);
      }
    }
  }

  function renderTrace() {
    const isMeko = state.backend === "meko";
    const missingNote = formatMissingEnvNote();
    if (els.traceSubtitle) {
      els.traceSubtitle.textContent = isMeko
        ? `Live Meko MCP calls to ${state.endpoints.mcp} (memory_add / memory_search with agent_id attribution).`
        : `Local memory trace — no Meko call was made.${missingNote ? ` ${missingNote}.` : ""} Maps 1:1 to Meko MCP memory_add and memory_search once MEKO_API_KEY and MEKO_DATAPACK_ID are exported.`;
    }

    const allOps = state.trace || [];
    const readOps = allOps.filter((op) => op.op === "recall");
    const writeOps = allOps.filter((op) => op.op === "remember");
    if (els.traceCounts) {
      els.traceCounts.textContent = `${allOps.length} ${allOps.length === 1 ? "op" : "ops"} · ${readOps.length} reads · ${writeOps.length} writes`;
    }

    const recordBySeq = new Map(state.records.map((r) => [r.seq, r]));
    const crossAgentReads = readOps.filter((op) =>
      (op.source_agents || []).some((src) => src !== op.agent)
    );
    if (els.demoMomentCallout && els.demoMomentText) {
      if (crossAgentReads.length > 0) {
        const latestByAgent = new Map();
        for (const op of crossAgentReads) {
          if (op.agent !== "ui_search") {
            latestByAgent.set(op.agent, op);
          }
        }
        const sourceOps = latestByAgent.size > 0 ? Array.from(latestByAgent.values()) : crossAgentReads.slice(-2);
        const highlights = sourceOps.map((op) => {
          const externalSeqs = (op.matched_seqs || []).filter((s) => {
            const rec = recordBySeq.get(s);
            return rec ? rec.agent !== op.agent : true;
          });
          const seqList = externalSeqs.length > 0 ? externalSeqs : (op.matched_seqs || []);
          const others = Array.from(
            new Set(
              seqList
                .map((s) => recordBySeq.get(s)?.agent)
                .filter((ag) => ag && ag !== op.agent)
            )
          );
          const fallbackOthers = (op.source_agents || []).filter((src) => src !== op.agent);
          const writerLabel = (others.length > 0 ? others : fallbackOthers).join(", ");
          const seqLabel = seqList.map((s) => `#${s}`).join(", ");
          return `${op.agent} read ${seqLabel} from ${writerLabel}`;
        });
        els.demoMomentText.textContent = `${highlights.join(" · ")} — zero direct agent-to-agent calls.`;
        els.demoMomentCallout.hidden = false;
      } else {
        els.demoMomentCallout.hidden = true;
      }
    }

    const filtered = allOps.filter((op) =>
      state.traceFilter === "all" ? true : op.op === state.traceFilter
    );
    if (!els.traceList || !els.traceEmpty) return;

    if (filtered.length === 0) {
      els.traceList.hidden = true;
      els.traceList.textContent = "";
      els.traceEmpty.hidden = false;
      return;
    }

    els.traceEmpty.hidden = true;
    els.traceList.hidden = false;
    els.traceList.textContent = "";

    for (const op of filtered) {
      const isRead = op.op === "recall";
      const row = el("div", `trace-row ${isRead ? "trace-row--read" : "trace-row--write"}`);
      row.setAttribute("role", "listitem");

      const meta = el("div", "trace-row-meta");
      meta.appendChild(el("span", "seq-stamp", `#${op.op_id}`));
      const isOpMeko = op.backend === "meko";
      meta.appendChild(
        el(
          "span",
          `badge ${isOpMeko ? "badge--sent" : "badge--neutral"}`,
          isOpMeko ? "MEKO MCP" : "LOCAL"
        )
      );
      meta.appendChild(
        el(
          "span",
          `badge ${isRead ? "badge--held" : "badge--bill"}`,
          isOpMeko ? op.mcp_tool : `local ${op.op}`
        )
      );
      meta.appendChild(el("span", "trace-agent", op.agent));
      if (isRead && (op.source_agents || []).length > 0) {
        meta.appendChild(
          el("span", "trace-handoff", `← ${op.source_agents.join(", ")}`)
        );
      }
      meta.appendChild(el("span", "trace-ms", `${Number(op.elapsed_ms || 0).toFixed(2)} ms`));

      const body = el("div", "trace-row-body");
      const baseDetail = isRead ? `Query: “${op.detail}”` : `Saved kind: ${op.detail}`;
      body.appendChild(
        el(
          "span",
          "trace-detail",
          isOpMeko ? baseDetail : `${baseDetail} · maps to ${op.mcp_tool}`
        )
      );

      const seqsWrap = el("div", "trace-seqs");
      if ((op.matched_seqs || []).length === 0) {
        seqsWrap.appendChild(el("span", "muted-note", "0 matches"));
      } else {
        for (const seq of op.matched_seqs) {
          const rec = recordBySeq.get(seq);
          if (rec) {
            const btn = el("button", "seq-link", `#${seq}`);
            btn.type = "button";
            btn.title = `Inspect record #${seq} (${rec.agent})`;
            btn.addEventListener("click", () => openRecordDialog(rec, btn));
            seqsWrap.appendChild(btn);
          } else {
            seqsWrap.appendChild(el("span", "fact-chip", `#${seq}`));
          }
        }
      }
      body.appendChild(seqsWrap);

      row.appendChild(meta);
      row.appendChild(body);
      els.traceList.appendChild(row);
    }
  }

  function getCenterpieceSteps() {
    const isMeko = state.backend === "meko";
    if (state.vizMode === "live" && state.trace.length > 0) {
      return state.trace.slice(0, 8).map((op, i) => {
        const isRead = op.op === "recall";
        const seqs = (op.matched_seqs || []).map((s) => `#${s}`).join(", ") || "none";
        const writers = (op.source_agents || []).join(", ") || "none";
        const isOpMeko = op.backend === "meko";
        const opLabel = isOpMeko ? op.mcp_tool || (isRead ? "memory_search" : "memory_add") : `local ${op.op}`;
        return {
          num: String(op.op_id || i + 1).padStart(2, "0"),
          shortTitle: isRead ? "Read" : op.detail || "Write",
          shortSub: op.agent,
          badgeClass: isRead ? "badge--peach" : "badge--mint",
          kindLabel: isRead ? "Recall op" : "Remember op",
          tool: opLabel,
          leftRole: isRead ? "Reader agent" : "Writer agent",
          leftName: op.agent,
          leftTag: op.op,
          pipeOp: opLabel,
          pipeArrow: isRead ? "←" : "→",
          hubSeq: seqs,
          pipeRightOp: `${Number(op.elapsed_ms || 0).toFixed(2)} ms`,
          pipeRightArrow: "→",
          rightRole: isRead ? "Source writer(s)" : "Saved kind",
          rightName: isRead ? writers : op.detail || "memory",
          rightTag: isOpMeko ? "MEKO MCP" : "LOCAL",
          title: isRead
            ? `${op.agent} searched “${op.detail}”`
            : `${op.agent} wrote ${op.detail} (${seqs})`,
          body: isRead
            ? `Returned ${op.result_count} record(s) [${seqs}] authored by [${writers}] via ${isOpMeko ? "live Meko MCP memory_search" : "local in-process recall (no Meko call made)"}.`
            : `Persisted record ${seqs} into ${isOpMeko ? "Meko Cloud MCP" : "in-process LocalMemory (no Meko call made)"} so other agents can immediately recall it.`,
          targetSeq: (op.matched_seqs || [])[0] || null,
        };
      });
    }
    return STORY_STEPS;
  }

  function renderCenterpiece() {
    if (!els.vizStepper) return;
    const isMeko = state.backend === "meko";
    const liveOpsCount = (state.trace || []).length;
    if (els.vizLiveCount) els.vizLiveCount.textContent = String(liveOpsCount);

    for (const btn of els.vizModeBtns) {
      const mode = btn.dataset.vizMode;
      const active = mode === state.vizMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
      if (mode === "live") {
        btn.disabled = liveOpsCount === 0;
        btn.title = liveOpsCount === 0 ? "Run Ravi story or save a record to populate live ops" : "Step through real recorded operations";
      }
    }

    if (state.vizMode === "live" && liveOpsCount === 0) {
      state.vizMode = "story";
    }

    const steps = getCenterpieceSteps();
    if (state.vizStep >= steps.length) state.vizStep = steps.length - 1;
    if (state.vizStep < 0) state.vizStep = 0;

    if (els.vizStatusChip) {
      if (state.vizMode === "live") {
        els.vizStatusChip.textContent = isMeko ? "Live · Meko MCP" : "Live · Local trace";
        els.vizStatusChip.className = "badge badge--mint";
      } else if (state.records.length > 0) {
        els.vizStatusChip.textContent = isMeko ? "Story + Live Meko" : "Story + Live data";
        els.vizStatusChip.className = "badge badge--yellow";
      } else {
        els.vizStatusChip.textContent = "Preview guide (static)";
        els.vizStatusChip.className = "badge badge--peach";
      }
    }

    els.vizStepper.textContent = "";
    steps.forEach((step, idx) => {
      const li = document.createElement("li");
      const btn = el("button", "step-node");
      btn.type = "button";
      if (idx === state.vizStep) {
        btn.classList.add("is-active");
        btn.setAttribute("aria-current", "step");
      } else if (idx < state.vizStep) {
        btn.classList.add("is-visited");
      }
      btn.appendChild(el("span", "step-num", step.num));
      const label = el("span", "step-label");
      label.appendChild(el("strong", "", step.shortTitle));
      label.appendChild(el("span", "", step.shortSub));
      btn.appendChild(label);
      btn.addEventListener("click", () => {
        state.vizStep = idx;
        renderCenterpiece();
      });
      li.appendChild(btn);
      els.vizStepper.appendChild(li);
    });

    const cur = steps[state.vizStep];
    if (!cur) return;
    els.vizLeftRole.textContent = cur.leftRole;
    els.vizLeftName.textContent = cur.leftName;
    els.vizLeftTag.textContent = cur.leftTag;
    els.vizPipeOp.textContent = cur.pipeOp;
    els.vizPipeArrow.textContent = cur.pipeArrow;
    els.vizHubTitle.textContent = isMeko ? "Meko Cloud" : "Local Memory";
    els.vizHubSeq.textContent = cur.hubSeq;
    els.vizPipeRightOp.textContent = cur.pipeRightOp;
    els.vizPipeRightArrow.textContent = cur.pipeRightArrow;
    els.vizRightRole.textContent = cur.rightRole;
    els.vizRightName.textContent = cur.rightName;
    els.vizRightTag.textContent = cur.rightTag;

    els.vizStepBadge.textContent = `Step ${String(state.vizStep + 1).padStart(2, "0")} / ${String(steps.length).padStart(2, "0")}`;
    els.vizCaptionKind.textContent = cur.kindLabel;
    els.vizCaptionKind.className = `badge ${cur.badgeClass}`;
    els.vizCaptionTool.textContent = cur.tool;
    els.vizCaptionTitle.textContent = cur.title;
    els.vizCaptionBody.textContent = cur.body;

    els.vizPrevBtn.disabled = state.vizStep <= 0;
    els.vizNextBtn.disabled = state.vizStep >= steps.length - 1;

    const matchedRec = cur.targetSeq ? state.records.find((r) => r.seq === cur.targetSeq) : null;
    if (matchedRec) {
      els.vizInspectBtn.hidden = false;
      els.vizInspectBtn.textContent = `Inspect #${matchedRec.seq}`;
      els.vizInspectBtn.dataset.inspectSeq = String(matchedRec.seq);
    } else {
      els.vizInspectBtn.hidden = true;
      delete els.vizInspectBtn.dataset.inspectSeq;
    }
  }

  function renderAll() {
    renderHeaderAndMetrics();
    renderCenterpiece();
    renderBoard();
    renderTrace();
    renderSnapshot();
  }

  function openRecordDialog(rec, trigger) {
    els.recordDialogMeta.textContent = `Record #${rec.seq} · ${rec.agent}`;
    els.recordDialogTitle.textContent = `${kindLabel(rec.kind)} memory`;
    els.recordDialogBadges.textContent = "";
    els.recordDialogBadges.appendChild(el("span", `badge badge--${rec.kind}`, kindLabel(rec.kind)));
    els.recordDialogBadges.appendChild(el("span", "badge badge--neutral", rec.agent));
    els.recordDialogClean.textContent = rec.clean_text;

    els.recordDialogFacts.textContent = "";
    const entries = Object.entries(rec.facts || {});
    if (entries.length === 0) {
      const box = el("div");
      box.appendChild(el("dt", "", "facts"));
      box.appendChild(el("dd", "", "None parsed"));
      els.recordDialogFacts.appendChild(box);
    } else {
      for (const [k, v] of entries) {
        const box = el("div");
        box.appendChild(el("dt", "", k));
        box.appendChild(el("dd", "", v));
        els.recordDialogFacts.appendChild(box);
      }
    }
    els.recordDialogRaw.textContent = rec.raw_text;
    openModal(els.recordDialog, trigger);
  }

  function showActionResult(title, summaryText, payload) {
    els.resultHeading.textContent = title;
    els.resultSummary.textContent = summaryText;
    els.resultJson.textContent = JSON.stringify(payload, null, 2);
    els.resultCard.hidden = false;
  }

  function clearSearch() {
    if (searchDebounceTimer) {
      window.clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }
    if (searchAbortController) {
      searchAbortController.abort();
      searchAbortController = null;
    }
    state.searchQuery = "";
    state.searchResults = null;
    state.searchPending = false;
    els.searchInput.value = "";
    renderBoard();
  }

  async function runRecallSearch(rawQuery, submitBtn = null) {
    const query = rawQuery.trim();
    if (!query) {
      clearSearch();
      return;
    }
    if (searchAbortController) {
      searchAbortController.abort();
    }
    searchAbortController = new AbortController();
    const { signal } = searchAbortController;
    state.searchQuery = query;
    state.searchPending = true;
    renderBoard();
    if (submitBtn) setButtonBusy(submitBtn, true, "Searching…");
    try {
      const data = await api(`/api/search?q=${encodeURIComponent(query)}`, { signal });
      if (signal.aborted) return;
      state.searchQuery = data.query;
      state.searchResults = data.results || [];
      if (Array.isArray(data.trace)) {
        state.trace = data.trace;
      }
      state.searchPending = false;
      renderBoard();
      renderTrace();
      renderCenterpiece();
    } catch (err) {
      if (err && err.name === "AbortError") return;
      state.searchPending = false;
      renderBoard();
      showToast(err.message, "error");
    } finally {
      if (submitBtn) setButtonBusy(submitBtn, false);
    }
  }

  function updateBillPreview() {
    const qty = Number(els.billForm.qty.value);
    const price = Number(els.billForm.price_each.value);
    const paid = Number(els.billForm.paid.value);
    els.billPreview.classList.remove("computed-hint--warn", "computed-hint--ok");

    if (
      els.billForm.qty.value === "" ||
      els.billForm.price_each.value === "" ||
      els.billForm.paid.value === ""
    ) {
      els.billPreview.textContent =
        "Enter qty, price, and amount paid to preview total and pending due.";
      return;
    }
    if (qty <= 0 || price < 0 || paid < 0 || Number.isNaN(qty) || Number.isNaN(price) || Number.isNaN(paid)) {
      els.billPreview.textContent = "Use whole numbers (qty ≥ 1, price ≥ 0, paid ≥ 0).";
      els.billPreview.classList.add("computed-hint--warn");
      return;
    }
    const total = qty * price;
    const due = total - paid;
    if (due < 0) {
      els.billPreview.textContent = `Paid (₹${paid}) exceeds total (₹${total}). Adjust amount paid.`;
      els.billPreview.classList.add("computed-hint--warn");
    } else if (due === 0) {
      els.billPreview.textContent = `Total ₹${total} · Paid in full (₹0 pending).`;
      els.billPreview.classList.add("computed-hint--ok");
    } else {
      els.billPreview.textContent = `Total ₹${total} · Paid ₹${paid} · ₹${due} pending.`;
    }
  }

  function selectTab(tab) {
    for (const t of els.tabs) {
      const selected = t === tab;
      t.classList.toggle("is-active", selected);
      t.setAttribute("aria-selected", String(selected));
      t.tabIndex = selected ? 0 : -1;
    }
    const targetId = tab.getAttribute("aria-controls");
    for (const panel of els.panels) {
      panel.hidden = panel.id !== targetId;
    }
  }

  async function runDemo(triggerBtn) {
    setButtonBusy(triggerBtn, true, "Running story…");
    try {
      const data = await api("/api/demo", { method: "POST", body: "{}" });
      clearSearch();
      state.filterKind = "all";
      state.filterAgent = "all";
      syncFilterUI();
      applyServerState(data.state);
      const r = data.result;
      showActionResult(
        "Ravi & rice story complete",
        `Bill saved (₹${r.bill.total} total, ₹${r.bill.due} due), pay day corrected to ${r.corrected_pay_day}, stock flagged (${r.stock.stock_left} left), Thursday held, Friday sent.`,
        r
      );
      showToast("Ran Ravi & rice story through all three agents.");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setButtonBusy(triggerBtn, false);
    }
  }

  function syncFilterUI() {
    for (const chip of els.filterChips) {
      const active = chip.dataset.kind === state.filterKind;
      chip.classList.toggle("is-active", active);
      chip.setAttribute("aria-pressed", String(active));
    }
    els.agentFilter.value = state.filterAgent;
  }

  function bindEvents() {
    // Tabs with keyboard navigation (Arrow + Home/End per WAI-ARIA pattern)
    els.tabs.forEach((tab, idx) => {
      tab.addEventListener("click", () => selectTab(tab));
      tab.addEventListener("keydown", (event) => {
        if (event.key === "ArrowRight" || event.key === "ArrowDown") {
          event.preventDefault();
          const next = els.tabs[(idx + 1) % els.tabs.length];
          selectTab(next);
          next.focus();
        } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
          event.preventDefault();
          const prev = els.tabs[(idx - 1 + els.tabs.length) % els.tabs.length];
          selectTab(prev);
          prev.focus();
        } else if (event.key === "Home") {
          event.preventDefault();
          selectTab(els.tabs[0]);
          els.tabs[0].focus();
        } else if (event.key === "End") {
          event.preventDefault();
          const last = els.tabs[els.tabs.length - 1];
          selectTab(last);
          last.focus();
        }
      });
    });

    // Clear aria-invalid live as user edits form fields
    [els.billForm, els.corrForm, els.stockForm, els.remindForm].forEach((form) => {
      form.addEventListener("input", (event) => {
        if (event.target && event.target.hasAttribute && event.target.hasAttribute("aria-invalid")) {
          event.target.removeAttribute("aria-invalid");
        }
      });
      form.addEventListener("change", (event) => {
        if (event.target && event.target.hasAttribute && event.target.hasAttribute("aria-invalid")) {
          event.target.removeAttribute("aria-invalid");
        }
      });
    });

    // Quick-fill example buttons
    document.querySelectorAll("[data-fill]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = btn.dataset.fill;
        if (preset === "bill-ravi") {
          els.billForm.customer.value = "Ravi";
          els.billForm.item.value = "rice";
          els.billForm.qty.value = "5";
          els.billForm.price_each.value = "60";
          els.billForm.paid.value = "100";
          els.billForm.pay_day.value = "Thursday";
          els.billForm.delivery.value = "evening";
          updateBillPreview();
        } else if (preset === "correction-ravi") {
          els.corrForm.customer.value = "Ravi";
          els.corrForm.new_day.value = "Friday";
        } else if (preset === "stock-ravi") {
          els.stockForm.item.value = "rice";
          els.stockForm.stock_left.value = "8";
          els.stockForm.low_at.value = "10";
        } else if (preset === "remind-ravi") {
          els.remindForm.customer.value = "Ravi";
          els.remindForm.today.value = "Thursday";
        }
      });
    });

    ["input", "change"].forEach((evt) => {
      els.billForm.qty.addEventListener(evt, updateBillPreview);
      els.billForm.price_each.addEventListener(evt, updateBillPreview);
      els.billForm.paid.addEventListener(evt, updateBillPreview);
    });

    // Bill submit
    els.billForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearFormInvalid(els.billForm, els.billError);
      const btn = els.billForm.querySelector('button[type="submit"]');
      const customer = els.billForm.customer.value.trim();
      const item = els.billForm.item.value.trim();
      const qty = els.billForm.qty.value;
      const priceEach = els.billForm.price_each.value;
      const paid = els.billForm.paid.value;
      const payDay = els.billForm.pay_day.value;
      const delivery = els.billForm.delivery.value;
      const tempId =
        customer && item && qty && priceEach !== "" && paid !== ""
          ? addOptimisticRecord(
              "bill_agent",
              "bill",
              `${customer} bought ${qty} ${item}. Saving bill to shared memory…`,
              { customer, item, qty, pay_day: payDay, delivery }
            )
          : null;
      setButtonBusy(btn, true, "Saving bill…");
      try {
        const data = await api("/api/bill", {
          method: "POST",
          body: JSON.stringify({
            customer: els.billForm.customer.value,
            item: els.billForm.item.value,
            qty,
            price_each: priceEach,
            paid,
            pay_day: payDay,
            delivery,
          }),
        });
        clearSearch();
        applyServerState(data.state);
        showActionResult(
          "Bill saved",
          `${data.result.customer} bought ${data.result.item}. Total ₹${data.result.total}, ₹${data.result.due} pending.`,
          data.result
        );
        showToast(`Saved bill for ${data.result.customer}.`);
      } catch (err) {
        if (tempId) removeOptimisticRecord(tempId);
        setFormInvalid(els.billForm, err.message, els.billError);
        showToast(err.message, "error");
      } finally {
        setButtonBusy(btn, false);
      }
    });

    // Correction submit
    els.corrForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearFormInvalid(els.corrForm, els.corrError);
      const btn = els.corrForm.querySelector('button[type="submit"]');
      const customer = els.corrForm.customer.value.trim();
      const newDay = els.corrForm.new_day.value;
      const tempId = customer
        ? addOptimisticRecord(
            "bill_agent",
            "preference",
            `Correction. ${customer} pays on ${newDay}. Saving…`,
            { customer, pay_day: newDay }
          )
        : null;
      setButtonBusy(btn, true, "Saving correction…");
      try {
        const data = await api("/api/correction", {
          method: "POST",
          body: JSON.stringify({
            customer: els.corrForm.customer.value,
            new_day: newDay,
          }),
        });
        clearSearch();
        applyServerState(data.state);
        showActionResult(
          "Pay day corrected",
          `${data.result.customer} now pays on ${data.result.pay_day}. ReminderAgent will read this correction.`,
          data.result
        );
        showToast(`Updated ${data.result.customer}’s pay day to ${data.result.pay_day}.`, "amber");
      } catch (err) {
        if (tempId) removeOptimisticRecord(tempId);
        setFormInvalid(els.corrForm, err.message, els.corrError);
        showToast(err.message, "error");
      } finally {
        setButtonBusy(btn, false);
      }
    });

    // Stock submit
    els.stockForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearFormInvalid(els.stockForm, els.stockError);
      const btn = els.stockForm.querySelector('button[type="submit"]');
      const item = els.stockForm.item.value.trim();
      const stockLeft = els.stockForm.stock_left.value;
      const lowAt = els.stockForm.low_at.value;
      const isLikelyLow =
        item && stockLeft !== "" && Number(stockLeft) <= Number(lowAt === "" ? 10 : lowAt);
      const tempId = isLikelyLow
        ? addOptimisticRecord(
            "stock_agent",
            "stock_alert",
            `Checking ${item} stock (${stockLeft} left)…`,
            { item, stock_left: stockLeft }
          )
        : null;
      setButtonBusy(btn, true, "Checking stock…");
      try {
        const data = await api("/api/stock", {
          method: "POST",
          body: JSON.stringify({
            item: els.stockForm.item.value,
            stock_left: stockLeft,
            low_at: lowAt,
          }),
        });
        clearSearch();
        applyServerState(data.state);
        const r = data.result;
        showActionResult(
          r.low ? "Low stock alert saved" : "Stock level healthy",
          r.low
            ? `${r.item}: ${r.stock_left} left after selling ${r.sold}. Keep ${r.reserve} aside for the regular customer.`
            : `${r.item}: ${r.stock_left} left after selling ${r.sold}. No alert written.`,
          r
        );
        showToast(
          r.low ? `Low stock alert recorded for ${r.item}.` : `${r.item} stock is sufficient.`,
          r.low ? "amber" : "default"
        );
      } catch (err) {
        if (tempId) removeOptimisticRecord(tempId);
        setFormInvalid(els.stockForm, err.message, els.stockError);
        showToast(err.message, "error");
      } finally {
        setButtonBusy(btn, false);
      }
    });

    // Reminder submit
    els.remindForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearFormInvalid(els.remindForm, els.remindError);
      const btn = els.remindForm.querySelector('button[type="submit"]');
      const customer = els.remindForm.customer.value.trim();
      const today = els.remindForm.today.value;
      const tempId = customer
        ? addOptimisticRecord(
            "reminder_agent",
            "decision",
            `Checking ${customer}’s bill and pay day for ${today}…`,
            { customer, today }
          )
        : null;
      setButtonBusy(btn, true, "Checking memory…");
      try {
        const data = await api("/api/remind", {
          method: "POST",
          body: JSON.stringify({
            customer: els.remindForm.customer.value,
            today,
          }),
        });
        clearSearch();
        applyServerState(data.state);
        const r = data.result;
        showActionResult(
          r.sent ? "Reminder sent & logged" : "Reminder not sent",
          r.message || r.reason || "Decision recorded.",
          r
        );
        showToast(
          r.sent ? "Pay-day reminder recorded as sent." : r.reason || "Reminder held.",
          r.sent ? "default" : "amber"
        );
      } catch (err) {
        if (tempId) removeOptimisticRecord(tempId);
        setFormInvalid(els.remindForm, err.message, els.remindError);
        showToast(err.message, "error");
      } finally {
        setButtonBusy(btn, false);
      }
    });

    // Debounced live search via memory.recall()
    els.searchInput.addEventListener("input", () => {
      const value = els.searchInput.value;
      if (searchDebounceTimer) window.clearTimeout(searchDebounceTimer);
      if (!value.trim()) {
        clearSearch();
        return;
      }
      els.clearSearchBtn.hidden = false;
      searchDebounceTimer = window.setTimeout(() => {
        runRecallSearch(value);
      }, 260);
    });

    els.searchForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (searchDebounceTimer) {
        window.clearTimeout(searchDebounceTimer);
        searchDebounceTimer = null;
      }
      const btn = els.searchForm.querySelector('button[type="submit"]');
      await runRecallSearch(els.searchInput.value, btn);
    });

    els.clearSearchBtn.addEventListener("click", clearSearch);
    els.searchBannerClear.addEventListener("click", clearSearch);

    // Kind filter chips
    for (const chip of els.filterChips) {
      chip.addEventListener("click", () => {
        state.filterKind = chip.dataset.kind;
        syncFilterUI();
        renderBoard();
      });
    }

    // Trace filter chips
    for (const chip of els.traceFilterChips) {
      chip.addEventListener("click", () => {
        state.traceFilter = chip.dataset.traceFilter || "all";
        for (const c of els.traceFilterChips) {
          const active = c === chip;
          c.classList.toggle("is-active", active);
          c.setAttribute("aria-pressed", String(active));
        }
        renderTrace();
      });
    }

    // Agent filter
    els.agentFilter.addEventListener("change", () => {
      state.filterAgent = els.agentFilter.value;
      renderBoard();
    });

    els.emptyResetFiltersBtn.addEventListener("click", () => {
      clearSearch();
      state.filterKind = "all";
      state.filterAgent = "all";
      syncFilterUI();
      renderBoard();
    });

    // Demo + retry + dismiss
    els.runDemoBtn.addEventListener("click", () => runDemo(els.runDemoBtn));
    els.emptyDemoBtn.addEventListener("click", () => runDemo(els.emptyDemoBtn));
    if (els.vizRunLiveBtn) {
      els.vizRunLiveBtn.addEventListener("click", () => runDemo(els.vizRunLiveBtn));
    }
    els.retryStateBtn.addEventListener("click", loadState);
    els.dismissResultBtn.addEventListener("click", () => {
      els.resultCard.hidden = true;
    });

    // Centerpiece interactive stepper + mode toggles + decision paths
    els.vizModeBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.vizMode;
        if (mode === "live" && state.trace.length === 0) return;
        state.vizMode = mode;
        state.vizStep = 0;
        renderCenterpiece();
      });
    });
    if (els.vizPrevBtn) {
      els.vizPrevBtn.addEventListener("click", () => {
        state.vizStep = Math.max(0, state.vizStep - 1);
        renderCenterpiece();
      });
    }
    if (els.vizNextBtn) {
      els.vizNextBtn.addEventListener("click", () => {
        const steps = getCenterpieceSteps();
        state.vizStep = Math.min(steps.length - 1, state.vizStep + 1);
        renderCenterpiece();
      });
    }
    if (els.vizInspectBtn) {
      els.vizInspectBtn.addEventListener("click", () => {
        const seq = Number(els.vizInspectBtn.dataset.inspectSeq);
        const rec = state.records.find((r) => r.seq === seq);
        if (rec) openRecordDialog(rec, els.vizInspectBtn);
      });
    }
    if (els.vizStepper) {
      els.vizStepper.addEventListener("keydown", (event) => {
        const steps = getCenterpieceSteps();
        if (event.key === "ArrowRight") {
          event.preventDefault();
          state.vizStep = Math.min(steps.length - 1, state.vizStep + 1);
          renderCenterpiece();
          const btns = els.vizStepper.querySelectorAll(".step-node");
          if (btns[state.vizStep]) btns[state.vizStep].focus();
        } else if (event.key === "ArrowLeft") {
          event.preventDefault();
          state.vizStep = Math.max(0, state.vizStep - 1);
          renderCenterpiece();
          const btns = els.vizStepper.querySelectorAll(".step-node");
          if (btns[state.vizStep]) btns[state.vizStep].focus();
        } else if (event.key === "Home") {
          event.preventDefault();
          state.vizStep = 0;
          renderCenterpiece();
          const btns = els.vizStepper.querySelectorAll(".step-node");
          if (btns[0]) btns[0].focus();
        } else if (event.key === "End") {
          event.preventDefault();
          state.vizStep = steps.length - 1;
          renderCenterpiece();
          const btns = els.vizStepper.querySelectorAll(".step-node");
          if (btns[state.vizStep]) btns[state.vizStep].focus();
        }
      });
    }
    document.querySelectorAll("[data-jump-step]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Math.max(0, Number(btn.dataset.jumpStep) - 1);
        state.vizMode = "story";
        state.vizStep = Math.min(STORY_STEPS.length - 1, idx);
        renderCenterpiece();
        const tabId = btn.dataset.openTab;
        if (tabId) {
          const tab = document.getElementById(tabId);
          if (tab) selectTab(tab);
        }
        const centerpiece = document.getElementById("centerpiece");
        if (centerpiece) {
          centerpiece.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    });

    // Dialog open/close + focus restore
    els.backendPill.addEventListener("click", () => openModal(els.backendDialog, els.backendPill));
    document.querySelectorAll("[data-open-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = document.getElementById(btn.dataset.openDialog);
        openModal(target, btn);
      });
    });
    document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = document.getElementById(btn.dataset.closeDialog);
        if (target && target.open) target.close();
      });
    });

    // Copy Meko setup commands
    if (els.copyMekoCmdBtn && els.mekoSetupCmd) {
      els.copyMekoCmdBtn.addEventListener("click", async () => {
        const text = els.mekoSetupCmd.textContent || "";
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            await navigator.clipboard.writeText(text);
          } else {
            const area = document.createElement("textarea");
            area.value = text;
            area.setAttribute("readonly", "");
            area.style.position = "fixed";
            area.style.left = "-9999px";
            document.body.appendChild(area);
            area.select();
            document.execCommand("copy");
            area.remove();
          }
          els.copyMekoCmdBtn.textContent = "Copied";
          showToast("Copied Meko setup commands.");
          window.setTimeout(() => {
            els.copyMekoCmdBtn.textContent = "Copy commands";
          }, 1800);
        } catch {
          showToast("Could not copy commands. Select the text manually.", "error");
        }
      });
    }

    // Close modal on backdrop click and restore trigger focus
    [els.recordDialog, els.backendDialog, els.resetDialog].forEach((dialog) => {
      dialog.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
      });
      dialog.addEventListener("close", () => {
        if (lastDialogTrigger && typeof lastDialogTrigger.focus === "function" && lastDialogTrigger.isConnected) {
          lastDialogTrigger.focus();
        }
        lastDialogTrigger = null;
      });
    });

    // Reset local store
    els.resetBtn.addEventListener("click", () => {
      if (state.resettable) openModal(els.resetDialog, els.resetBtn);
    });

    els.confirmResetBtn.addEventListener("click", async () => {
      setButtonBusy(els.confirmResetBtn, true, "Resetting…");
      try {
        const data = await api("/api/reset", { method: "POST", body: "{}" });
        els.resetDialog.close();
        clearSearch();
        state.filterKind = "all";
        state.filterAgent = "all";
        syncFilterUI();
        els.resultCard.hidden = true;
        applyServerState(data.state);
        showToast("Local memory store reset.");
      } catch (err) {
        els.resetDialog.close();
        showToast(err.message, "error");
      } finally {
        setButtonBusy(els.confirmResetBtn, false);
      }
    });
  }

  bindEvents();
  loadState();
})();

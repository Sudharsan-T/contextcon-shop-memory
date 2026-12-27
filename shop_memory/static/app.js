(() => {
  "use strict";

  const state = {
    backend: "local",
    status: "",
    resettable: true,
    endpoints: {
      mcp: "https://mcp.mekodata.ai/mcp",
      rest: "https://api.mekodata.ai/api/v1",
    },
    records: [],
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
  };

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

    filterChips: Array.from(document.querySelectorAll(".filter-chip")),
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
    endpointMcp: document.getElementById("endpoint-mcp"),
    endpointRest: document.getElementById("endpoint-rest"),

    resetDialog: document.getElementById("reset-dialog"),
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
    const response = await fetch(path, {
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      ...options,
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
  }

  function applyServerState(next) {
    state.backend = next.backend || "local";
    state.status = next.status || "";
    state.resettable = Boolean(next.resettable);
    if (next.endpoints) state.endpoints = next.endpoints;
    state.records = Array.isArray(next.records) ? next.records : [];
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

  function renderHeaderAndMetrics() {
    const isMeko = state.backend === "meko";
    els.backendPillLabel.textContent = isMeko ? "Meko MCP" : "Local store";
    els.backendPill.classList.toggle("status-pill--meko", isMeko);
    els.backendPill.classList.toggle("status-pill--local", !isMeko);

    els.statusBanner.classList.toggle("status-banner--meko", isMeko);
    els.statusBannerText.textContent = state.status
      ? `Memory: ${state.status}`
      : isMeko
      ? "Memory: Meko MCP backend active."
      : "Memory: local store. Meko is not connected.";

    els.backendDialogBox.classList.toggle("callout-box--meko", isMeko);
    els.backendDialogMode.textContent = isMeko ? "Meko Cloud MCP" : "Local in-process store";
    els.backendDialogStatus.textContent = state.status || "No status reported.";
    els.endpointMcp.textContent = state.endpoints.mcp;
    els.endpointRest.textContent = state.endpoints.rest;

    els.flowBackendLabel.textContent = isMeko ? "Meko MCP" : "Local store";

    els.resetBtn.disabled = !state.resettable;
    els.resetBtn.title = state.resettable
      ? "Clear local in-process memory"
      : "Remote Meko datapacks cannot be wiped from this UI";

    const byKind = state.summary.by_kind || {};
    els.metricTotal.textContent = String(state.summary.total_records || 0);
    els.metricBills.textContent = String(byKind.bill || 0);
    els.metricPrefs.textContent = String(byKind.preference || 0);
    els.metricAlerts.textContent = String(byKind.stock_alert || 0);
    els.metricDecisions.textContent = String(byKind.decision || 0);

    const byAgent = state.summary.by_agent || {};
    const fmt = (n) => `${n} ${n === 1 ? "write" : "writes"}`;
    els.agentCountBill.textContent = fmt(byAgent.bill_agent || 0);
    els.agentCountStock.textContent = fmt(byAgent.stock_agent || 0);
    els.agentCountReminder.textContent = fmt(byAgent.reminder_agent || 0);
  }

  function getVisibleRecords() {
    const source = state.searchResults !== null ? state.searchResults : state.records;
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

    const hasSearch = state.searchResults !== null;
    els.searchBanner.hidden = !hasSearch;
    els.clearSearchBtn.hidden = !hasSearch;
    if (hasSearch) {
      els.searchBannerText.textContent = `Showing ${state.searchResults.length} recall ${
        state.searchResults.length === 1 ? "match" : "matches"
      } for “${state.searchQuery}”`;
    }

    const visible = getVisibleRecords();
    const hasActiveFilters = state.filterKind !== "all" || state.filterAgent !== "all" || hasSearch;

    if (visible.length === 0) {
      els.memoryGrid.hidden = true;
      els.boardEmpty.hidden = false;
      if (hasSearch && state.searchResults.length === 0) {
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

    card.addEventListener("click", () => openRecordDialog(rec));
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

  function renderAll() {
    renderHeaderAndMetrics();
    renderBoard();
    renderSnapshot();
  }

  function openRecordDialog(rec) {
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
    els.recordDialog.showModal();
  }

  function showActionResult(title, summaryText, payload) {
    els.resultHeading.textContent = title;
    els.resultSummary.textContent = summaryText;
    els.resultJson.textContent = JSON.stringify(payload, null, 2);
    els.resultCard.hidden = false;
  }

  function clearSearch() {
    state.searchQuery = "";
    state.searchResults = null;
    els.searchInput.value = "";
    renderBoard();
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
    // Tabs with keyboard navigation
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
      els.billError.hidden = true;
      const btn = els.billForm.querySelector('button[type="submit"]');
      setButtonBusy(btn, true, "Saving bill…");
      try {
        const data = await api("/api/bill", {
          method: "POST",
          body: JSON.stringify({
            customer: els.billForm.customer.value,
            item: els.billForm.item.value,
            qty: els.billForm.qty.value,
            price_each: els.billForm.price_each.value,
            paid: els.billForm.paid.value,
            pay_day: els.billForm.pay_day.value,
            delivery: els.billForm.delivery.value,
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
        els.billError.textContent = err.message;
        els.billError.hidden = false;
      } finally {
        setButtonBusy(btn, false);
      }
    });

    // Correction submit
    els.corrForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      els.corrError.hidden = true;
      const btn = els.corrForm.querySelector('button[type="submit"]');
      setButtonBusy(btn, true, "Saving correction…");
      try {
        const data = await api("/api/correction", {
          method: "POST",
          body: JSON.stringify({
            customer: els.corrForm.customer.value,
            new_day: els.corrForm.new_day.value,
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
        els.corrError.textContent = err.message;
        els.corrError.hidden = false;
      } finally {
        setButtonBusy(btn, false);
      }
    });

    // Stock submit
    els.stockForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      els.stockError.hidden = true;
      const btn = els.stockForm.querySelector('button[type="submit"]');
      setButtonBusy(btn, true, "Checking stock…");
      try {
        const data = await api("/api/stock", {
          method: "POST",
          body: JSON.stringify({
            item: els.stockForm.item.value,
            stock_left: els.stockForm.stock_left.value,
            low_at: els.stockForm.low_at.value,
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
        els.stockError.textContent = err.message;
        els.stockError.hidden = false;
      } finally {
        setButtonBusy(btn, false);
      }
    });

    // Reminder submit
    els.remindForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      els.remindError.hidden = true;
      const btn = els.remindForm.querySelector('button[type="submit"]');
      setButtonBusy(btn, true, "Checking memory…");
      try {
        const data = await api("/api/remind", {
          method: "POST",
          body: JSON.stringify({
            customer: els.remindForm.customer.value,
            today: els.remindForm.today.value,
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
        els.remindError.textContent = err.message;
        els.remindError.hidden = false;
      } finally {
        setButtonBusy(btn, false);
      }
    });

    // Search via memory.recall()
    els.searchForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const query = els.searchInput.value.trim();
      if (!query) {
        clearSearch();
        return;
      }
      const btn = els.searchForm.querySelector('button[type="submit"]');
      setButtonBusy(btn, true, "Searching…");
      try {
        const data = await api(`/api/search?q=${encodeURIComponent(query)}`);
        state.searchQuery = data.query;
        state.searchResults = data.results || [];
        renderBoard();
      } catch (err) {
        showToast(err.message, "error");
      } finally {
        setButtonBusy(btn, false);
      }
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
    els.retryStateBtn.addEventListener("click", loadState);
    els.dismissResultBtn.addEventListener("click", () => {
      els.resultCard.hidden = true;
    });

    // Dialog open/close
    els.backendPill.addEventListener("click", () => els.backendDialog.showModal());
    document.querySelectorAll("[data-open-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = document.getElementById(btn.dataset.openDialog);
        if (target && typeof target.showModal === "function") target.showModal();
      });
    });
    document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = document.getElementById(btn.dataset.closeDialog);
        if (target && target.open) target.close();
      });
    });

    // Close modal on backdrop click
    [els.recordDialog, els.backendDialog, els.resetDialog].forEach((dialog) => {
      dialog.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
      });
    });

    // Reset local store
    els.resetBtn.addEventListener("click", () => {
      if (state.resettable) els.resetDialog.showModal();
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

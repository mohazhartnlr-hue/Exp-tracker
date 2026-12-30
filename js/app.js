/* My Expenses — Main dashboard controller (v2: Multi-bank, Payment Methods, Udhar, Printable PDF) */
(function () {
  const S = window.ExpenseStore;

  const VIEW_META = {
    overview: { title: "Overview", subtitle: "Your monthly spending at a glance" },
    history: { title: "Transactions", subtitle: "Search, filter, edit, or export your entries" },
    udhar: { title: "Udhar (Lend & Borrow)", subtitle: "Track money friends owe you or you owe them" },
    insights: { title: "Insights", subtitle: "See where your money really goes" },
    budget: { title: "Budget", subtitle: "Control your monthly limit and daily safe spend" },
    settings: { title: "Accounts & Data", subtitle: "Banks, categories, appearance, reports, and backups" },
  };

  const ui = {
    view: "overview",
    ym: S.currentMonthKey(),
    accountId: "all", // "all" or specific account.id
    catManagerType: "expense",
    newCatColor: S.COLORS[0],
    newCatIcon: "tag",
    newAccColor: S.COLORS[3],
    // Transaction modal state
    editingId: null,
    txType: "expense",
    txCategoryId: "food",
    txPaymentMethod: "upi",
    txAccountId: "",
    // Udhar modal state
    udharEditingId: null,
    udharKind: "lent",
    udharPaymentMethod: "upi",
    udharPayId: null,
    udharFilters: {
      search: "",
      kind: "all",
      status: "pending",
    },
    // Import modal state
    pendingImport: null,
    importMode: "merge",
    // History filters
    filters: {
      search: "",
      type: "all",
      category: "all",
      method: "all",
      scope: "month",
      tag: "all",
      sort: "newest",
      from: "",
      to: "",
    },
  };

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function hydrateIcons(root = document) {
    root.querySelectorAll("[data-icon]").forEach((el) => {
      const name = el.getAttribute("data-icon");
      const size = Number(el.getAttribute("data-size")) || 18;
      el.innerHTML = window.svgIcon(name, size);
    });
  }

  function syncThemeControls() {
    const isDark = window.ThemeManager.get() === "dark";
    const icon = window.svgIcon(isDark ? "sun" : "moon", 18);
    const label = isDark ? "Switch to light mode" : "Switch to dark mode";
    ["sidebarThemeBtn", "mobileThemeBtn"].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) {
        btn.innerHTML = icon;
        btn.setAttribute("aria-label", label);
        btn.setAttribute("title", label);
      }
    });
    const toggle = document.getElementById("prefDarkToggle");
    if (toggle) toggle.checked = isDark;
  }

  function getActiveAccountLabel() {
    if (ui.accountId === "all") return "All Accounts";
    const acc = S.getAccountMap()[ui.accountId];
    return acc ? acc.name : "All Accounts";
  }

  function getAccountIcon(type) {
    const found = S.ACCOUNT_TYPES.find((a) => a.id === type);
    return found ? found.icon : "bank";
  }

  function getDefaultModalAccountId() {
    if (ui.accountId !== "all" && S.getAccountMap()[ui.accountId]) return ui.accountId;
    const first = S.getAccounts()[0];
    return first ? first.id : "acc_bank";
  }

  // ---- Toast notifications (with optional Undo action) ----
  function showToast(message, opts = {}) {
    const host = document.getElementById("toastContainer");
    const toast = document.createElement("div");
    toast.className = `toast ${opts.kind || "success"}`;
    const iconName = opts.kind === "error" ? "alert" : "check";
    toast.innerHTML = `${window.svgIcon(iconName, 17)}<span>${esc(message)}</span>`;

    if (opts.undoLabel && typeof opts.onUndo === "function") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "toast-undo";
      btn.textContent = opts.undoLabel;
      btn.addEventListener("click", () => {
        opts.onUndo();
        toast.remove();
      });
      toast.appendChild(btn);
    }

    host.appendChild(toast);
    const ms = opts.duration || (opts.onUndo ? 5500 : 2800);
    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transition = "opacity 0.2s ease";
      setTimeout(() => toast.remove(), 220);
    }, ms);
  }

  // ---- File download helper ----
  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---- Account Switcher (Topbar) ----
  function renderAccountSwitcher() {
    const accounts = S.getAccounts();
    if (ui.accountId !== "all" && !accounts.some((a) => a.id === ui.accountId)) {
      ui.accountId = "all";
    }
    const sel = document.getElementById("accountSwitcher");
    if (!sel) return;
    sel.innerHTML = `<option value="all">All Accounts</option>` +
      accounts.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("");
    sel.value = ui.accountId;
  }

  function populateAccountSelect(selectId, selectedId) {
    const sel = document.getElementById(selectId);
    if (!sel) return;
    const accounts = S.getAccounts();
    sel.innerHTML = accounts.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("");
    sel.value = accounts.some((a) => a.id === selectedId) ? selectedId : (accounts[0]?.id || "");
  }

  // ---- Navigation ----
  function setView(view) {
    if (!VIEW_META[view]) view = "overview";
    ui.view = view;
    document.querySelectorAll(".view").forEach((el) => {
      el.classList.toggle("active", el.id === `view-${view}`);
    });
    document.querySelectorAll("[data-view]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === view);
    });
    document.getElementById("pageTitle").textContent = VIEW_META[view].title;
    document.getElementById("pageSubtitle").textContent = VIEW_META[view].subtitle;
    renderCurrentView();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function renderMonthPicker() {
    document.getElementById("monthLabelBtn").textContent = S.formatMonthLabel(ui.ym, true);
  }

  function renderCurrentView() {
    renderAccountSwitcher();
    renderMonthPicker();
    if (ui.view === "overview") renderOverview();
    else if (ui.view === "history") renderHistory();
    else if (ui.view === "udhar") renderUdhar();
    else if (ui.view === "insights") renderInsights();
    else if (ui.view === "budget") renderBudget();
    else if (ui.view === "settings") renderSettings();
  }

  // ---- Shared Transaction Row HTML ----
  function txRowHTML(tx, catMap, accMap, methMap) {
    const cat = catMap[tx.categoryId] || { name: "Other", icon: "box", color: "#94A3B8" };
    const acc = accMap[tx.accountId];
    const meth = methMap[tx.paymentMethod] || S.PAYMENT_METHODS[0];
    const title = tx.title || cat.name;
    const isIncome = tx.type === "income";
    const bgTint = `${cat.color}22`;
    const tagsHtml = (tx.tags || []).map((g) => `<span class="tx-tag">#${esc(g)}</span>`).join("");
    const noteHtml = tx.note ? `<span style="color:var(--text-muted)">· ${esc(tx.note)}</span>` : "";
    const accBadge = acc ? `<span class="tx-acc-badge">${esc(acc.name)}</span>` : "";
    const methodBadge = `<span class="tx-method-badge">${window.svgIcon(meth.icon, 11)} ${esc(meth.short)}</span>`;

    return `
      <div class="tx-row" data-tx-id="${esc(tx.id)}">
        <div class="tx-cat-icon" style="background:${esc(bgTint)};color:${esc(cat.color)};">
          ${window.svgIcon(cat.icon, 19)}
        </div>
        <div class="tx-info">
          <div class="tx-title-line">
            <span class="tx-title">${esc(title)}</span>
            ${methodBadge}
            ${ui.accountId === "all" ? accBadge : ""}
          </div>
          <div class="tx-meta">
            <span>${esc(cat.name)}</span>
            <span>· ${esc(S.formatDateLabel(tx.date))}</span>
            ${tagsHtml}
            ${noteHtml}
          </div>
        </div>
        <div class="tx-amount tabular ${isIncome ? "income" : "expense"}">
          ${isIncome ? "+" : "-"}${esc(S.formatINR(tx.amount))}
        </div>
        <div class="tx-actions">
          <button type="button" class="tx-action-btn edit" data-action="edit" data-id="${esc(tx.id)}" aria-label="Edit entry" title="Edit">
            ${window.svgIcon("edit", 15)}
          </button>
          <button type="button" class="tx-action-btn del" data-action="delete" data-id="${esc(tx.id)}" aria-label="Delete entry" title="Delete">
            ${window.svgIcon("trash", 15)}
          </button>
        </div>
      </div>`;
  }

  function bindTxActions(container) {
    container.querySelectorAll("[data-action='edit']").forEach((btn) => {
      btn.addEventListener("click", () => openEditModal(btn.dataset.id));
    });
    container.querySelectorAll("[data-action='delete']").forEach((btn) => {
      btn.addEventListener("click", () => handleDeleteTx(btn.dataset.id));
    });
  }

  function handleDeleteTx(id) {
    const removed = S.deleteTransaction(id);
    if (!removed) return;
    renderCurrentView();
    showToast("Entry deleted", {
      undoLabel: "Undo",
      onUndo: () => {
        S.restoreTransaction(removed);
        renderCurrentView();
        showToast("Entry restored");
      },
    });
  }

  // ---- OVERVIEW ----
  function renderOverview() {
    const sum = S.getMonthSummary(ui.ym, ui.accountId);
    const catMap = S.getCategoryMap();
    const accMap = S.getAccountMap();
    const methMap = S.getMethodMap();
    const expCount = sum.txs.filter((t) => t.type === "expense").length;
    const incCount = sum.txs.filter((t) => t.type === "income").length;

    // Accounts Balance Strip (quick one-tap bank switching)
    const balances = S.getAccountBalances();
    const totalAllBal = balances.reduce((s, a) => s + a.balance, 0);
    const strip = document.getElementById("overviewAccountsStrip");
    strip.innerHTML = `
      <button type="button" class="acc-pill-card ${ui.accountId === "all" ? "active" : ""}" data-pick-acc="all">
        <span class="acc-dot-icon" style="background:var(--accent-soft);color:var(--accent);">
          ${window.svgIcon("wallet", 17)}
        </span>
        <span class="acc-pill-info">
          <span class="acc-pill-name">All Accounts</span>
          <span class="acc-pill-bal" style="color:${totalAllBal < 0 ? "var(--expense)" : "var(--text)"}">${esc(S.formatINR(totalAllBal))}</span>
        </span>
      </button>` +
      balances.map((a) => `
        <button type="button" class="acc-pill-card ${ui.accountId === a.id ? "active" : ""}" data-pick-acc="${esc(a.id)}">
          <span class="acc-dot-icon" style="background:${esc(a.color)}22;color:${esc(a.color)};">
            ${window.svgIcon(getAccountIcon(a.type), 17)}
          </span>
          <span class="acc-pill-info">
            <span class="acc-pill-name">${esc(a.name)}</span>
            <span class="acc-pill-bal" style="color:${a.balance < 0 ? "var(--expense)" : "var(--text)"}">${esc(S.formatINR(a.balance))}</span>
          </span>
        </button>`).join("");

    strip.querySelectorAll("[data-pick-acc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.accountId = btn.dataset.pickAcc;
        renderCurrentView();
      });
    });

    // Status Banner
    const bannerHost = document.getElementById("overviewBannerHost");
    if (sum.hasBudget && sum.pct >= 100) {
      bannerHost.innerHTML = `
        <div class="status-banner danger">
          <div class="status-banner-content">
            ${window.svgIcon("alert", 19)}
            <span><strong>Budget exceeded!</strong> ${ui.accountId === "all" ? "You've" : `${esc(getActiveAccountLabel())} has`} spent <strong>${esc(S.formatINR(Math.abs(sum.remaining)))}</strong> over your ${esc(S.formatINR(sum.budget))} monthly limit.</span>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="bannerBudgetBtn">Adjust</button>
        </div>`;
    } else if (sum.hasBudget && sum.pct >= 75) {
      bannerHost.innerHTML = `
        <div class="status-banner warning">
          <div class="status-banner-content">
            ${window.svgIcon("alert", 19)}
            <span><strong>Heads up:</strong> You've used <strong>${Math.round(sum.pct)}%</strong> of your monthly budget with ${sum.daysLeft} day${sum.daysLeft === 1 ? "" : "s"} left.</span>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="bannerBudgetBtn">View Budget</button>
        </div>`;
    } else if (sum.hasBudget && sum.monthStatus === "current" && sum.projectedSpend > sum.budget && sum.totalExpense > 0) {
      bannerHost.innerHTML = `
        <div class="status-banner info">
          <div class="status-banner-content">
            ${window.svgIcon("sparkles", 18)}
            <span>At your current pace (~${esc(S.formatINR(sum.avgDailySpend))}/day), you may spend <strong>${esc(S.formatINR(sum.projectedSpend))}</strong> this month.</span>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="bannerBudgetBtn">Details</button>
        </div>`;
    } else if (!sum.hasBudget && S.getState().transactions.length === 0) {
      bannerHost.innerHTML = `
        <div class="status-banner info">
          <div class="status-banner-content">
            ${window.svgIcon("target", 18)}
            <span>Welcome! Start by setting a monthly budget limit so you can track your daily safe-to-spend allowance.</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="bannerBudgetBtn">Set Budget</button>
        </div>`;
    } else {
      bannerHost.innerHTML = "";
    }
    const bBtn = document.getElementById("bannerBudgetBtn");
    if (bBtn) bBtn.addEventListener("click", () => setView("budget"));

    // KPI Cards
    document.getElementById("kpiBalanceLabel").textContent = ui.accountId === "all"
      ? "Remaining Balance"
      : `${getActiveAccountLabel()} Balance`;
    const balEl = document.getElementById("kpiBalance");
    balEl.textContent = S.formatINR(sum.allTimeBalance);
    balEl.className = `kpi-value tabular ${sum.allTimeBalance < 0 ? "negative" : sum.allTimeBalance > 0 ? "positive" : ""}`;
    document.getElementById("kpiBalanceMeta").textContent = `This month net: ${S.formatINR(sum.net, { signed: true })}`;

    document.getElementById("kpiSpent").textContent = S.formatINR(sum.totalExpense);
    document.getElementById("kpiSpentMeta").textContent = sum.hasBudget
      ? `${Math.round(sum.pct)}% of ${S.formatINR(sum.budget)} · ${expCount} entr${expCount === 1 ? "y" : "ies"}`
      : `${expCount} expense${expCount === 1 ? "" : "s"} logged`;

    document.getElementById("kpiIncome").textContent = S.formatINR(sum.totalIncome);
    document.getElementById("kpiIncomeMeta").textContent = `${incCount} income entr${incCount === 1 ? "y" : "ies"}`;

    const safeEl = document.getElementById("kpiSafe");
    const safeMeta = document.getElementById("kpiSafeMeta");
    if (!sum.hasBudget) {
      safeEl.textContent = "—";
      safeEl.className = "kpi-value tabular";
      safeMeta.textContent = "Set a monthly budget to unlock";
    } else if (sum.monthStatus === "past") {
      safeEl.textContent = sum.remaining >= 0 ? "Under" : "Over";
      safeEl.className = `kpi-value tabular ${sum.remaining >= 0 ? "positive" : "negative"}`;
      safeMeta.textContent = `${S.formatINR(Math.abs(sum.remaining))} ${sum.remaining >= 0 ? "saved" : "over limit"}`;
    } else if (sum.dailySafe < 0) {
      safeEl.textContent = "₹0 / day";
      safeEl.className = "kpi-value tabular negative";
      safeMeta.textContent = `Over budget by ${S.formatINR(Math.abs(sum.remaining))}`;
    } else {
      safeEl.textContent = `${S.formatINR(sum.dailySafe)} / d`;
      safeEl.className = `kpi-value tabular ${sum.pct >= 75 ? "warning" : "positive"}`;
      safeMeta.textContent = `${sum.daysLeft} day${sum.daysLeft === 1 ? "" : "s"} left (${sum.monthStatus === "future" ? "full month" : "incl. today"})`;
    }

    // Budget Meter Strip
    const fill = document.getElementById("budgetProgressFill");
    const marker = document.getElementById("budgetPaceMarker");
    const figures = document.getElementById("budgetStripFigures");
    const leftTxt = document.getElementById("budgetStripLeft");
    const editBtn = document.getElementById("budgetStripEditBtn");

    if (!sum.hasBudget) {
      fill.style.width = "0%";
      fill.className = "progress-fill";
      marker.classList.add("hidden");
      figures.innerHTML = `<span style="color:var(--text-muted)">No limit set for ${esc(S.formatMonthLabel(ui.ym, true))}</span>`;
      leftTxt.textContent = "Add a monthly budget to unlock warnings & daily safe spend.";
      editBtn.textContent = "Set Budget";
    } else {
      const clampedPct = Math.min(100, Math.max(0, sum.pct));
      fill.style.width = `${clampedPct}%`;
      fill.className = `progress-fill ${sum.pct >= 100 ? "danger" : sum.pct >= 75 ? "warning" : ""}`;
      if (sum.monthStatus === "current") {
        marker.style.left = `${Math.min(100, Math.max(0, sum.timeElapsedPct))}%`;
        marker.classList.remove("hidden");
      } else {
        marker.classList.add("hidden");
      }
      figures.innerHTML = `<strong>${esc(S.formatINR(sum.totalExpense))}</strong> of ${esc(S.formatINR(sum.budget))}${sum.isCustomOverride ? " (custom)" : ""}`;
      leftTxt.textContent = sum.remaining >= 0
        ? `${S.formatINR(sum.remaining)} left · ${Math.round(sum.pct)}% used`
        : `${S.formatINR(Math.abs(sum.remaining))} over budget (${Math.round(sum.pct)}%)`;
      editBtn.textContent = "Edit Budget";
    }

    // Charts
    const breakdown = S.getCategoryBreakdown(ui.ym, "expense", ui.accountId);
    window.Charts.renderDonut(
      document.getElementById("overviewDonut"),
      breakdown,
      sum.totalExpense,
      {
        onSelect: (categoryId) => {
          ui.filters.type = "expense";
          ui.filters.category = categoryId;
          ui.filters.scope = "month";
          setView("history");
        },
      }
    );

    const dailySeries = S.getDailyExpenseSeries(ui.ym, ui.accountId);
    const budgetPerDay = sum.hasBudget ? sum.budget / sum.totalDays : 0;
    window.Charts.renderDailyBars(
      document.getElementById("overviewDailyChart"),
      dailySeries,
      budgetPerDay
    );

    // Recent transactions
    document.getElementById("recentSub").textContent = ui.accountId === "all"
      ? `Latest entries for ${S.formatMonthLabel(ui.ym, true)}`
      : `${getActiveAccountLabel()} entries for ${S.formatMonthLabel(ui.ym, true)}`;

    const recentHost = document.getElementById("recentTxHost");
    const sorted = [...sum.txs].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).slice(0, 6);
    if (sorted.length === 0) {
      recentHost.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${window.svgIcon("wallet", 26)}</div>
          <h3>No entries for ${esc(S.formatMonthLabel(ui.ym, true))}</h3>
          <p>${ui.accountId === "all"
            ? "Your tracker starts completely clean. Add your first expense or income to see charts, balance, and daily safe-to-spend come alive."
            : `No entries logged in ${esc(getActiveAccountLabel())} this month yet.`}</p>
          <div class="empty-actions">
            <button type="button" class="btn btn-primary" id="emptyAddExpBtn">
              ${window.svgIcon("plus", 16)} Add First Expense
            </button>
            <button type="button" class="btn btn-secondary" id="emptySetBudgetBtn">
              ${window.svgIcon("target", 16)} Set Monthly Budget
            </button>
          </div>
        </div>`;
      document.getElementById("emptyAddExpBtn").addEventListener("click", () => openAddModal("expense"));
      document.getElementById("emptySetBudgetBtn").addEventListener("click", () => setView("budget"));
    } else {
      recentHost.innerHTML = `<div class="tx-list">${sorted.map((t) => txRowHTML(t, catMap, accMap, methMap)).join("")}</div>`;
      bindTxActions(recentHost);
    }
  }

  // ---- HISTORY (TRANSACTIONS) ----
  function populateFilterDropdowns() {
    const catSelect = document.getElementById("filterCategory");
    const cats = S.getCategories();
    catSelect.innerHTML = `<option value="all">All Categories</option>` +
      `<optgroup label="Expenses">${cats.filter((c) => c.type === "expense").map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</optgroup>` +
      `<optgroup label="Income">${cats.filter((c) => c.type === "income").map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</optgroup>`;
    catSelect.value = cats.some((c) => c.id === ui.filters.category) ? ui.filters.category : "all";

    const methodSelect = document.getElementById("filterMethod");
    methodSelect.innerHTML = `<option value="all">All Methods</option>` +
      S.PAYMENT_METHODS.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join("");
    methodSelect.value = ui.filters.method;

    const tagSelect = document.getElementById("filterTag");
    const tags = S.getAllTags();
    tagSelect.innerHTML = `<option value="all">Any tag</option>` +
      tags.map((g) => `<option value="${esc(g)}">#${esc(g)}</option>`).join("");
    tagSelect.value = tags.includes(ui.filters.tag) ? ui.filters.tag : "all";

    document.getElementById("filterSearch").value = ui.filters.search;
    document.getElementById("filterType").value = ui.filters.type;
    document.getElementById("filterScope").value = ui.filters.scope;
    document.getElementById("filterSort").value = ui.filters.sort;
    document.getElementById("filterFrom").value = ui.filters.from;
    document.getElementById("filterTo").value = ui.filters.to;
    document.getElementById("customRangeRow").classList.toggle("hidden", ui.filters.scope !== "custom");
  }

  function getFilteredTransactions() {
    const catMap = S.getCategoryMap();
    const accMap = S.getAccountMap();
    const methMap = S.getMethodMap();
    const f = ui.filters;
    const q = f.search.trim().toLowerCase();

    const today = S.todayISO();
    const last30Cutoff = (() => {
      const d = new Date();
      d.setDate(d.getDate() - 29);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    })();

    const list = S.getState().transactions.filter((t) => {
      if (ui.accountId !== "all" && t.accountId !== ui.accountId) return false;
      if (f.scope === "month" && !t.date.startsWith(ui.ym)) return false;
      if (f.scope === "last30" && (t.date < last30Cutoff || t.date > today)) return false;
      if (f.scope === "custom") {
        if (f.from && t.date < f.from) return false;
        if (f.to && t.date > f.to) return false;
      }
      if (f.type !== "all" && t.type !== f.type) return false;
      if (f.category !== "all" && t.categoryId !== f.category) return false;
      if (f.method !== "all" && t.paymentMethod !== f.method) return false;
      if (f.tag !== "all" && !(t.tags || []).includes(f.tag)) return false;
      if (q) {
        const cat = catMap[t.categoryId];
        const acc = accMap[t.accountId];
        const meth = methMap[t.paymentMethod];
        const hay = `${t.title} ${t.note} ${cat ? cat.name : ""} ${acc ? acc.name : ""} ${meth ? meth.name : ""} ${(t.tags || []).join(" ")} ${t.amount}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (f.sort === "oldest") return a.date.localeCompare(b.date) || a.createdAt - b.createdAt;
      if (f.sort === "highest") return b.amount - a.amount || b.date.localeCompare(a.date);
      if (f.sort === "lowest") return a.amount - b.amount || b.date.localeCompare(a.date);
      return b.date.localeCompare(a.date) || b.createdAt - a.createdAt;
    });

    return list;
  }

  function renderHistoryListOnly() {
    const catMap = S.getCategoryMap();
    const accMap = S.getAccountMap();
    const methMap = S.getMethodMap();
    const list = getFilteredTransactions();
    const sumExp = list.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
    const sumInc = list.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const net = sumInc - sumExp;

    document.getElementById("filterSummary").innerHTML = `
      <span>Showing <strong>${list.length}</strong> entr${list.length === 1 ? "y" : "ies"} (${esc(getActiveAccountLabel())})</span>
      <span style="color:var(--expense)">Expenses: <strong>${esc(S.formatINR(sumExp))}</strong></span>
      <span style="color:var(--accent)">Income: <strong>${esc(S.formatINR(sumInc))}</strong></span>
      <span>Net: <strong style="color:${net < 0 ? "var(--expense)" : net > 0 ? "var(--accent)" : "var(--text)"}">${esc(S.formatINR(net, { signed: true }))}</strong></span>`;

    const host = document.getElementById("historyListHost");
    if (list.length === 0) {
      host.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${window.svgIcon("search", 24)}</div>
          <h3>No matching transactions</h3>
          <p>${S.getState().transactions.length === 0
            ? "You haven't added any entries yet. Tap + Add Entry to log your first expense or income."
            : "Try changing your search query, bank account, method, or filters."}</p>
          <div class="empty-actions">
            <button type="button" class="btn btn-primary btn-sm" id="histEmptyAddBtn">${window.svgIcon("plus", 15)} Add Entry</button>
          </div>
        </div>`;
      document.getElementById("histEmptyAddBtn").addEventListener("click", () => openAddModal("expense"));
      return;
    }

    if (ui.filters.sort === "newest" || ui.filters.sort === "oldest") {
      const groups = [];
      let curDate = null;
      let curItems = [];
      list.forEach((t) => {
        if (t.date !== curDate) {
          if (curItems.length) groups.push({ date: curDate, items: curItems });
          curDate = t.date;
          curItems = [t];
        } else {
          curItems.push(t);
        }
      });
      if (curItems.length) groups.push({ date: curDate, items: curItems });

      host.innerHTML = groups.map((g) => {
        const dayExp = g.items.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
        const dayInc = g.items.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
        const dayLabel = dayExp > 0 && dayInc > 0
          ? `+${S.formatINR(dayInc)} · -${S.formatINR(dayExp)}`
          : dayExp > 0
            ? `-${S.formatINR(dayExp)}`
            : `+${S.formatINR(dayInc)}`;
        return `
          <div class="tx-group">
            <div class="tx-date-header">
              <span>${esc(S.formatDateLabel(g.date))}</span>
              <span class="tabular">${esc(dayLabel)}</span>
            </div>
            <div class="tx-list">${g.items.map((t) => txRowHTML(t, catMap, accMap, methMap)).join("")}</div>
          </div>`;
      }).join("");
    } else {
      host.innerHTML = `<div class="tx-list">${list.map((t) => txRowHTML(t, catMap, accMap, methMap)).join("")}</div>`;
    }

    bindTxActions(host);
  }

  function renderHistory() {
    populateFilterDropdowns();
    renderHistoryListOnly();
  }

  // ---- UDHAR (LEND & BORROW) ----
  function renderUdhar() {
    const sum = S.getUdharSummary();
    document.getElementById("udharReceiveKpi").textContent = S.formatINR(sum.toReceive);
    document.getElementById("udharPayKpi").textContent = S.formatINR(sum.toPay);
    const netEl = document.getElementById("udharNetKpi");
    netEl.textContent = S.formatINR(sum.net, { signed: true });
    netEl.className = `kpi-value tabular ${sum.net > 0 ? "positive" : sum.net < 0 ? "negative" : ""}`;
    document.getElementById("udharNetMeta").textContent = `${sum.pendingCount} pending · ${sum.settledCount} settled`;

    const q = ui.udharFilters.search.trim().toLowerCase();
    const today = S.todayISO();
    const accMap = S.getAccountMap();
    const methMap = S.getMethodMap();

    const list = S.getUdharList()
      .filter((u) => {
        const pending = Math.max(0, u.amount - (u.settledAmount || 0));
        const isSettled = pending <= 0.005;
        if (ui.udharFilters.status === "pending" && isSettled) return false;
        if (ui.udharFilters.status === "settled" && !isSettled) return false;
        if (ui.udharFilters.kind !== "all" && u.kind !== ui.udharFilters.kind) return false;
        if (q) {
          const hay = `${u.person} ${u.note} ${accMap[u.accountId]?.name || ""} ${methMap[u.paymentMethod]?.name || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

    const host = document.getElementById("udharListHost");
    if (list.length === 0) {
      host.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${window.svgIcon("users", 26)}</div>
          <h3>${S.getUdharList().length === 0 ? "No Udhar entries yet" : "No matching Udhar records"}</h3>
          <p>Keep track of money you lent to friends or borrowed from others — separate from your monthly budget and charts.</p>
          <div class="empty-actions">
            <button type="button" class="btn btn-primary btn-sm" id="udharEmptyAddBtn">
              ${window.svgIcon("plus", 15)} Add Udhar Record
            </button>
          </div>
        </div>`;
      document.getElementById("udharEmptyAddBtn").addEventListener("click", () => openUdharModal("lent"));
      return;
    }

    host.innerHTML = `<div class="tx-list">${list.map((u) => {
      const pending = Math.max(0, Math.round((u.amount - (u.settledAmount || 0)) * 100) / 100);
      const isSettled = pending <= 0.005;
      const isOverdue = !isSettled && u.dueDate && u.dueDate < today;
      const isLent = u.kind === "lent";
      const meth = methMap[u.paymentMethod] || S.PAYMENT_METHODS[0];
      const acc = accMap[u.accountId];
      const statusBadge = isSettled
        ? `<span class="udhar-status settled">${window.svgIcon("checkCircle", 11)} Settled</span>`
        : isOverdue
          ? `<span class="udhar-status overdue">${window.svgIcon("alert", 11)} Overdue</span>`
          : `<span class="udhar-status ${isLent ? "lent" : "borrowed"}">${isLent ? "To Receive" : "To Pay"}</span>`;
      const iconBg = isLent ? "var(--accent-soft)" : "var(--expense-soft)";
      const iconCol = isLent ? "var(--accent)" : "var(--expense)";

      return `
        <div class="udhar-row ${isSettled ? "settled" : ""}">
          <div class="tx-cat-icon" style="background:${iconBg};color:${iconCol};">
            ${window.svgIcon(isLent ? "arrowDownLeft" : "arrowUpRight", 19)}
          </div>
          <div class="tx-info">
            <div class="tx-title-line">
              <span class="tx-title">${esc(u.person)}</span>
              ${statusBadge}
              <span class="tx-method-badge">${window.svgIcon(meth.icon, 11)} ${esc(meth.short)}</span>
              ${acc ? `<span class="tx-acc-badge">${esc(acc.name)}</span>` : ""}
            </div>
            <div class="tx-meta">
              <span>${esc(S.formatDateLabel(u.date))}</span>
              ${u.dueDate ? `<span>· Due ${esc(S.formatDateLabel(u.dueDate))}</span>` : ""}
              ${u.settledAmount > 0 && !isSettled ? `<span>· Paid ${esc(S.formatINR(u.settledAmount))} of ${esc(S.formatINR(u.amount))}</span>` : ""}
              ${u.note ? `<span>· ${esc(u.note)}</span>` : ""}
            </div>
          </div>
          <div class="tx-amount tabular ${isSettled ? "" : isLent ? "income" : "expense"}">
            ${esc(S.formatINR(isSettled ? u.amount : pending))}
          </div>
          <div class="tx-actions">
            ${isSettled
              ? `<button type="button" class="btn btn-ghost btn-sm" data-udhar-reopen="${esc(u.id)}" style="padding:5px 8px;font-size:0.76rem;">Reopen</button>`
              : `<button type="button" class="btn btn-secondary btn-sm" data-udhar-settle="${esc(u.id)}" style="padding:5px 9px;font-size:0.76rem;">Settle</button>`}
            <button type="button" class="tx-action-btn" data-udhar-edit="${esc(u.id)}" aria-label="Edit Udhar" title="Edit">
              ${window.svgIcon("edit", 15)}
            </button>
            <button type="button" class="tx-action-btn del" data-udhar-del="${esc(u.id)}" aria-label="Delete Udhar" title="Delete">
              ${window.svgIcon("trash", 15)}
            </button>
          </div>
        </div>`;
    }).join("")}</div>`;

    host.querySelectorAll("[data-udhar-settle]").forEach((b) => {
      b.addEventListener("click", () => openUdharPayModal(b.dataset.udharSettle));
    });
    host.querySelectorAll("[data-udhar-reopen]").forEach((b) => {
      b.addEventListener("click", () => {
        S.reopenUdhar(b.dataset.udharReopen);
        renderUdhar();
        showToast("Marked as pending");
      });
    });
    host.querySelectorAll("[data-udhar-edit]").forEach((b) => {
      b.addEventListener("click", () => openUdharEditModal(b.dataset.udharEdit));
    });
    host.querySelectorAll("[data-udhar-del]").forEach((b) => {
      b.addEventListener("click", () => {
        const removed = S.deleteUdhar(b.dataset.udharDel);
        if (!removed) return;
        renderUdhar();
        showToast("Udhar record deleted", {
          undoLabel: "Undo",
          onUndo: () => {
            S.restoreUdhar(removed);
            renderUdhar();
            showToast("Udhar record restored");
          },
        });
      });
    });
  }

  function renderMethodChips(hostId, selectedId, onPick) {
    const host = document.getElementById(hostId);
    if (!host) return;
    host.innerHTML = S.PAYMENT_METHODS.map((m) => `
      <button type="button" class="method-chip ${selectedId === m.id ? "selected" : ""}" data-pick-method="${esc(m.id)}">
        <span style="color:${esc(m.color)};display:grid;place-items:center;">${window.svgIcon(m.icon, 14)}</span>
        <span>${esc(m.short)}</span>
      </button>`).join("");
    host.querySelectorAll("[data-pick-method]").forEach((b) => {
      b.addEventListener("click", () => onPick(b.dataset.pickMethod));
    });
  }

  function setUdharModalKind(kind) {
    ui.udharKind = kind === "borrowed" ? "borrowed" : "lent";
    document.getElementById("udharKindLent").classList.toggle("active", ui.udharKind === "lent");
    document.getElementById("udharKindBorrowed").classList.toggle("active", ui.udharKind === "borrowed");
  }

  function openUdharModal(defaultKind = "lent") {
    ui.udharEditingId = null;
    ui.udharPaymentMethod = "upi";
    document.getElementById("udharModalTitle").textContent = "Add Udhar";
    document.getElementById("udharSubmitBtn").textContent = "Save Udhar";
    document.getElementById("udharDeleteBtn").classList.add("hidden");
    document.getElementById("udharPerson").value = "";
    document.getElementById("udharAmount").value = "";
    document.getElementById("udharDate").value = S.todayISO();
    document.getElementById("udharDueDate").value = "";
    document.getElementById("udharNote").value = "";
    document.getElementById("udharFormError").classList.add("hidden");
    populateAccountSelect("udharAccount", getDefaultModalAccountId());
    setUdharModalKind(defaultKind);
    refreshUdharMethodChips();
    document.getElementById("udharModal").showModal();
    setTimeout(() => document.getElementById("udharPerson").focus(), 40);
  }

  function refreshUdharMethodChips() {
    renderMethodChips("udharMethodChips", ui.udharPaymentMethod, (mid) => {
      ui.udharPaymentMethod = mid;
      refreshUdharMethodChips();
    });
  }

  function openUdharEditModal(id) {
    const rec = S.getUdharList().find((u) => u.id === id);
    if (!rec) return;
    ui.udharEditingId = rec.id;
    ui.udharPaymentMethod = rec.paymentMethod || "upi";
    document.getElementById("udharModalTitle").textContent = "Edit Udhar";
    document.getElementById("udharSubmitBtn").textContent = "Save Changes";
    document.getElementById("udharDeleteBtn").classList.remove("hidden");
    document.getElementById("udharPerson").value = rec.person;
    document.getElementById("udharAmount").value = rec.amount;
    document.getElementById("udharDate").value = rec.date;
    document.getElementById("udharDueDate").value = rec.dueDate || "";
    document.getElementById("udharNote").value = rec.note || "";
    document.getElementById("udharFormError").classList.add("hidden");
    populateAccountSelect("udharAccount", rec.accountId);
    setUdharModalKind(rec.kind);
    refreshUdharMethodChips();
    document.getElementById("udharModal").showModal();
  }

  function openUdharPayModal(id) {
    const rec = S.getUdharList().find((u) => u.id === id);
    if (!rec) return;
    ui.udharPayId = rec.id;
    const pending = Math.max(0, Math.round((rec.amount - (rec.settledAmount || 0)) * 100) / 100);
    document.getElementById("udharPayTitle").textContent = rec.kind === "lent" ? `Receive from ${rec.person}` : `Pay ${rec.person}`;
    document.getElementById("udharPayDesc").textContent = `Pending amount: ${S.formatINR(pending)} (out of ${S.formatINR(rec.amount)}).`;
    document.getElementById("udharPayAmount").value = pending;
    document.getElementById("udharPayModal").showModal();
    setTimeout(() => document.getElementById("udharPayAmount").select(), 40);
  }

  // ---- INSIGHTS ----
  function renderInsights() {
    const ins = S.getInsights(ui.ym, ui.accountId);
    const catMap = S.getCategoryMap();
    const s = ins.summary;

    const topVal = ins.topCategory ? ins.topCategory.name : "—";
    const topDetail = ins.topCategory
      ? `${S.formatINR(ins.topCategory.amount)} (${ins.topCategory.share.toFixed(0)}% of spending)`
      : "No expenses this month";

    const biggestVal = ins.biggest ? S.formatINR(ins.biggest.amount) : "—";
    const biggestDetail = ins.biggest
      ? `${ins.biggest.title || (catMap[ins.biggest.categoryId]?.name || "Expense")} · ${S.formatDateLabel(ins.biggest.date)}`
      : "No expenses yet";

    const momVal = ins.momDelta === null ? "—" : `${ins.momDelta > 0 ? "+" : ""}${Math.round(ins.momDelta)}%`;
    const momDetail = ins.momDelta === null
      ? "Add last month's data to compare"
      : `${ins.momDelta > 0 ? "Higher" : "Lower"} than ${S.formatINR(ins.prevExpense)} last month`;

    const wkVal = (ins.weekendAvg > 0 || ins.weekdayAvg > 0)
      ? (ins.weekendAvg >= ins.weekdayAvg ? "Weekends higher" : "Weekdays higher")
      : "—";
    const wkDetail = (ins.weekendAvg > 0 || ins.weekdayAvg > 0)
      ? `Weekend avg ${S.formatINR(ins.weekendAvg)} vs weekday ${S.formatINR(ins.weekdayAvg)}`
      : "Needs at least one expense";

    const saveVal = ins.savingsRate === null ? "—" : `${Math.round(ins.savingsRate)}%`;
    const saveDetail = ins.savingsRate === null
      ? "Log income this month to track savings rate"
      : `Saved ${S.formatINR(s.net)} out of ${S.formatINR(s.totalIncome)}`;

    const topPayVal = ins.topPayment ? ins.topPayment.name : "—";
    const topPayDetail = ins.topPayment
      ? `${S.formatINR(ins.topPayment.amount)} (${ins.topPayment.share.toFixed(0)}% of spending)`
      : "No expenses logged";

    document.getElementById("insightsCardsHost").innerHTML = `
      <article class="card insight-card">
        <div class="insight-label">${window.svgIcon("flame", 15)} Top Category</div>
        <div class="insight-value">${esc(topVal)}</div>
        <div class="insight-detail">${esc(topDetail)}</div>
      </article>
      <article class="card insight-card">
        <div class="insight-label">${window.svgIcon("upi", 15)} Top Payment Method</div>
        <div class="insight-value">${esc(topPayVal)}</div>
        <div class="insight-detail">${esc(topPayDetail)}</div>
      </article>
      <article class="card insight-card">
        <div class="insight-label">${window.svgIcon("calendar", 15)} Average Daily Spend</div>
        <div class="insight-value tabular">${esc(S.formatINR(s.avgDailySpend))}</div>
        <div class="insight-detail">${s.daysElapsed} day${s.daysElapsed === 1 ? "" : "s"} counted · ${ins.expenseCount} expense${ins.expenseCount === 1 ? "" : "s"}</div>
      </article>
      <article class="card insight-card">
        <div class="insight-label">${window.svgIcon("arrowUpRight", 15)} Biggest Expense</div>
        <div class="insight-value tabular">${esc(biggestVal)}</div>
        <div class="insight-detail">${esc(biggestDetail)}</div>
      </article>
      <article class="card insight-card">
        <div class="insight-label">${window.svgIcon("trending", 15)} vs. Last Month</div>
        <div class="insight-value tabular" style="color:${ins.momDelta === null ? "var(--text)" : ins.momDelta > 0 ? "var(--expense)" : "var(--accent)"}">${esc(momVal)}</div>
        <div class="insight-detail">${esc(momDetail)}</div>
      </article>
      <article class="card insight-card">
        <div class="insight-label">${window.svgIcon("wallet", 15)} Savings Rate</div>
        <div class="insight-value tabular" style="color:${ins.savingsRate === null ? "var(--text)" : ins.savingsRate < 0 ? "var(--expense)" : "var(--accent)"}">${esc(saveVal)}</div>
        <div class="insight-detail">${esc(saveDetail)} · ${esc(wkVal)} (${esc(wkDetail)})</div>
      </article>
    `;

    window.Charts.renderSixMonthBars(
      document.getElementById("sixMonthChart"),
      S.getSixMonthSeries(ui.ym, ui.accountId)
    );

    const bdHost = document.getElementById("insightsBreakdownHost");
    if (ins.breakdown.length === 0) {
      bdHost.innerHTML = `<div class="chart-empty">${window.svgIcon("tag", 26)}<p>No spending categories to break down yet.</p></div>`;
    } else {
      bdHost.innerHTML = `<div class="breakdown-list">${ins.breakdown.map((row) => `
        <button type="button" class="breakdown-row" data-cat-jump="${esc(row.categoryId)}">
          <span class="tx-cat-icon" style="width:36px;height:36px;background:${esc(row.color)}22;color:${esc(row.color)};">
            ${window.svgIcon(row.icon, 17)}
          </span>
          <div style="min-width:0;">
            <strong style="display:block;font-size:0.9rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(row.name)}</strong>
            <span style="font-size:0.76rem;color:var(--text-muted);">${row.count} txn${row.count === 1 ? "" : "s"} · avg ${esc(S.formatINR(row.avg))}</span>
          </div>
          <div class="breakdown-bar-track">
            <div class="breakdown-bar-fill" style="width:${Math.max(3, row.share)}%;background:${esc(row.color)};"></div>
          </div>
          <div class="breakdown-amt tabular">
            <strong>${esc(S.formatINR(row.amount))}</strong>
            <span>${row.share.toFixed(1)}%</span>
          </div>
        </button>`).join("")}</div>`;

      bdHost.querySelectorAll("[data-cat-jump]").forEach((btn) => {
        btn.addEventListener("click", () => {
          ui.filters.type = "expense";
          ui.filters.category = btn.dataset.catJump;
          ui.filters.scope = "month";
          setView("history");
        });
      });
    }

    // Payment Methods breakdown
    const payHost = document.getElementById("insightsPaymentHost");
    if (ins.paymentBreakdown.length === 0) {
      payHost.innerHTML = `<div class="chart-empty">${window.svgIcon("card", 26)}<p>No payment method data for this month yet.</p></div>`;
    } else {
      payHost.innerHTML = `<div class="breakdown-list">${ins.paymentBreakdown.map((row) => `
        <button type="button" class="breakdown-row" data-method-jump="${esc(row.methodId)}">
          <span class="tx-cat-icon" style="width:36px;height:36px;background:${esc(row.color)}22;color:${esc(row.color)};">
            ${window.svgIcon(row.icon, 17)}
          </span>
          <div style="min-width:0;">
            <strong style="display:block;font-size:0.9rem;">${esc(row.name)}</strong>
            <span style="font-size:0.76rem;color:var(--text-muted);">${row.count} txn${row.count === 1 ? "" : "s"}</span>
          </div>
          <div class="breakdown-bar-track">
            <div class="breakdown-bar-fill" style="width:${Math.max(3, row.share)}%;background:${esc(row.color)};"></div>
          </div>
          <div class="breakdown-amt tabular">
            <strong>${esc(S.formatINR(row.amount))}</strong>
            <span>${row.share.toFixed(1)}%</span>
          </div>
        </button>`).join("")}</div>`;

      payHost.querySelectorAll("[data-method-jump]").forEach((btn) => {
        btn.addEventListener("click", () => {
          ui.filters.type = "expense";
          ui.filters.method = btn.dataset.methodJump;
          ui.filters.scope = "month";
          setView("history");
        });
      });
    }
  }

  // ---- BUDGET ----
  function renderBudget() {
    const state = S.getState();
    const sum = S.getMonthSummary(ui.ym, ui.accountId);
    const mName = S.formatMonthLabel(ui.ym);

    document.getElementById("defaultBudgetInput").value = state.budget.monthlyLimit > 0 ? state.budget.monthlyLimit : "";
    document.getElementById("overrideMonthName").textContent = mName;
    document.getElementById("overrideBudgetInput").value = sum.isCustomOverride ? state.budget.overrides[ui.ym] : "";
    document.getElementById("clearOverrideBtn").classList.toggle("hidden", !sum.isCustomOverride);
    document.getElementById("calcSub").textContent = `Live breakdown for ${mName} (${getActiveAccountLabel()})`;

    const host = document.getElementById("budgetCalcHost");
    if (!sum.hasBudget) {
      host.innerHTML = `
        <div class="empty-state" style="padding:28px 10px;">
          <div class="empty-icon">${window.svgIcon("target", 26)}</div>
          <h3>No budget limit set yet</h3>
          <p>Enter a monthly spending limit on the left to unlock your daily safe-to-spend allowance, pace meter, and overspending warnings.</p>
        </div>`;
      return;
    }

    const paceRatio = sum.timeElapsedPct > 0 ? sum.pct / sum.timeElapsedPct : 0;
    const statusClass = sum.pct >= 100 ? "danger" : sum.pct >= 75 ? "warning" : "";
    const paceMessage = sum.pct >= 100
      ? `Over budget by ${S.formatINR(Math.abs(sum.remaining))}. Try pausing non-essential expenses.`
      : sum.monthStatus === "past"
        ? `Month finished ${sum.remaining >= 0 ? `under budget by ${S.formatINR(sum.remaining)}` : `over budget by ${S.formatINR(Math.abs(sum.remaining))}`}.`
        : sum.monthStatus === "future"
          ? `Full month ahead: ${S.formatINR(sum.dailySafe)} per day keeps you on target.`
          : paceRatio > 1.15
            ? `You're spending faster than the month is passing (${Math.round(sum.pct)}% budget vs ${Math.round(sum.timeElapsedPct)}% time).`
            : `Great pace! You're tracking well inside your ${S.formatINR(sum.budget)} target.`;

    host.innerHTML = `
      <div class="calc-stat-grid">
        <div class="calc-stat">
          <span>Active Budget</span>
          <strong>${esc(S.formatINR(sum.budget))}</strong>
        </div>
        <div class="calc-stat">
          <span>Spent So Far</span>
          <strong style="color:var(--expense)">${esc(S.formatINR(sum.totalExpense))}</strong>
        </div>
        <div class="calc-stat">
          <span>${sum.remaining >= 0 ? "Remaining" : "Over Limit By"}</span>
          <strong style="color:${sum.remaining >= 0 ? "var(--accent)" : "var(--expense)"}">${esc(S.formatINR(Math.abs(sum.remaining)))}</strong>
        </div>
        <div class="calc-stat">
          <span>Days Left (${sum.monthStatus === "current" ? "incl. today" : "in month"})</span>
          <strong>${sum.daysLeft}</strong>
        </div>
        <div class="calc-stat">
          <span>Safe to Spend Today</span>
          <strong style="color:${sum.dailySafe !== null && sum.dailySafe < 0 ? "var(--expense)" : "var(--accent)"}">
            ${sum.dailySafe === null ? "—" : S.formatINR(Math.max(0, sum.dailySafe))}
          </strong>
        </div>
        <div class="calc-stat">
          <span>Projected Month End</span>
          <strong style="color:${sum.projectedSpend > sum.budget ? "var(--expense)" : "var(--text)"}">
            ${esc(S.formatINR(sum.projectedSpend))}
          </strong>
        </div>
      </div>

      <div style="margin-bottom:8px;display:flex;justify-content:space-between;font-size:0.82rem;color:var(--text-muted);">
        <span>Budget used: <strong style="color:var(--text)">${Math.round(sum.pct)}%</strong></span>
        ${sum.monthStatus === "current" ? `<span>Month elapsed: <strong style="color:var(--text)">${Math.round(sum.timeElapsedPct)}%</strong></span>` : ""}
      </div>
      <div class="progress-track" style="margin-bottom:12px;">
        <div class="progress-fill ${statusClass}" style="width:${Math.min(100, Math.max(0, sum.pct))}%"></div>
        ${sum.monthStatus === "current" ? `<div class="progress-marker" style="left:${Math.min(100, sum.timeElapsedPct)}%"></div>` : ""}
      </div>
      <p style="font-size:0.86rem;color:var(--text-secondary);">${esc(paceMessage)}</p>
    `;
  }

  // ---- SETTINGS: ACCOUNTS, CATEGORIES & DATA ----
  function renderAccountsManager() {
    const balances = S.getAccountBalances();
    const host = document.getElementById("accountsManageHost");
    host.innerHTML = balances.map((a) => `
      <div class="account-manage-row">
        <span class="acc-dot-icon" style="background:${esc(a.color)}22;color:${esc(a.color)};">
          ${window.svgIcon(getAccountIcon(a.type), 17)}
        </span>
        <div style="min-width:0;">
          <strong style="display:block;font-size:0.9rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(a.name)}</strong>
          <span style="font-size:0.75rem;color:var(--text-muted);">Opening: ${esc(S.formatINR(a.openingBalance || 0))} · ${a.txCount} txn${a.txCount === 1 ? "" : "s"}</span>
        </div>
        <strong class="tabular" style="font-size:0.92rem;color:${a.balance < 0 ? "var(--expense)" : "var(--text)"}">${esc(S.formatINR(a.balance))}</strong>
        <button type="button" class="tx-action-btn del" data-del-acc="${esc(a.id)}" ${balances.length <= 1 ? "disabled style='opacity:.35;cursor:not-allowed'" : ""} aria-label="Delete ${esc(a.name)}" title="Delete account">
          ${window.svgIcon("trash", 15)}
        </button>
      </div>`).join("");

    host.querySelectorAll("[data-del-acc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const res = S.deleteAccount(btn.dataset.delAcc);
        if (res.error) {
          showToast(res.error, { kind: "error" });
          return;
        }
        if (ui.accountId === btn.dataset.delAcc) ui.accountId = "all";
        renderAccountSwitcher();
        renderSettings();
        showToast(res.reassigned > 0
          ? `Account removed (${res.reassigned} entr${res.reassigned === 1 ? "y" : "ies"} moved to fallback)`
          : "Account removed");
      });
    });

    const cp = document.getElementById("accColorPicker");
    cp.innerHTML = S.COLORS.slice(0, 8).map((col) => `
      <button type="button" class="color-swatch ${ui.newAccColor === col ? "selected" : ""}"
        style="background:${col}" data-acc-color="${col}" aria-label="Pick account color ${col}"></button>`).join("");
    cp.querySelectorAll("[data-acc-color]").forEach((b) => {
      b.addEventListener("click", () => {
        ui.newAccColor = b.dataset.accColor;
        renderAccountsManager();
      });
    });
  }

  function renderCategoryManager() {
    document.getElementById("catTabExpense").classList.toggle("active", ui.catManagerType === "expense");
    document.getElementById("catTabIncome").classList.toggle("active", ui.catManagerType === "income");

    const list = S.getCategories(ui.catManagerType);
    const host = document.getElementById("catListHost");
    host.innerHTML = list.map((c) => {
      const protectedCat = c.id === "other_exp" || c.id === "other_inc";
      return `
        <span class="cat-pill-item">
          <span class="cat-pill-dot" style="background:${esc(c.color)}22;color:${esc(c.color)};">
            ${window.svgIcon(c.icon, 13)}
          </span>
          <span>${esc(c.name)}</span>
          ${protectedCat ? "" : `<button type="button" class="cat-del-btn" data-del-cat="${esc(c.id)}" aria-label="Delete ${esc(c.name)}" title="Delete category">${window.svgIcon("x", 13)}</button>`}
        </span>`;
    }).join("");

    host.querySelectorAll("[data-del-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const res = S.deleteCategory(btn.dataset.delCat);
        if (res.error) {
          showToast(res.error, { kind: "error" });
          return;
        }
        renderCategoryManager();
        showToast(res.reassigned > 0
          ? `Category deleted (${res.reassigned} entr${res.reassigned === 1 ? "y" : "ies"} moved to Other)`
          : "Category deleted");
      });
    });

    const cp = document.getElementById("catColorPicker");
    cp.innerHTML = S.COLORS.map((col) => `
      <button type="button" class="color-swatch ${ui.newCatColor === col ? "selected" : ""}"
        style="background:${col}" data-color="${col}" aria-label="Pick color ${col}"></button>`).join("");
    cp.querySelectorAll("[data-color]").forEach((b) => {
      b.addEventListener("click", () => {
        ui.newCatColor = b.dataset.color;
        renderCategoryManager();
      });
    });

    const ip = document.getElementById("catIconPicker");
    ip.innerHTML = window.CATEGORY_ICON_OPTIONS.map((ic) => `
      <button type="button" class="icon-choice ${ui.newCatIcon === ic ? "selected" : ""}"
        data-pick-icon="${ic}" aria-label="Pick icon ${ic}">${window.svgIcon(ic, 17)}</button>`).join("");
    ip.querySelectorAll("[data-pick-icon]").forEach((b) => {
      b.addEventListener("click", () => {
        ui.newCatIcon = b.dataset.pickIcon;
        renderCategoryManager();
      });
    });
  }

  function renderSettings() {
    renderAccountsManager();
    renderCategoryManager();
    syncThemeControls();
    const showDec = S.getState().settings.showDecimals;
    document.getElementById("prefDecimalsToggle").checked = showDec;
    document.getElementById("currencyPreview").textContent = S.formatINR(124500, { decimals: showDec });
    const st = S.getState();
    document.getElementById("dataCountSub").textContent =
      `${st.transactions.length} entries · ${st.accounts.length} accounts · ${st.udhar.length} Udhar records`;
  }

  // ---- PRINTABLE MONTHLY PDF SUMMARY ----
  function printMonthlySummary() {
    const sum = S.getMonthSummary(ui.ym, ui.accountId);
    const catBd = S.getCategoryBreakdown(ui.ym, "expense", ui.accountId);
    const payBd = S.getPaymentBreakdown(ui.ym, "expense", ui.accountId);
    const catMap = S.getCategoryMap();
    const accMap = S.getAccountMap();
    const methMap = S.getMethodMap();
    const balances = S.getAccountBalances();
    const udharSum = S.getUdharSummary();
    const txSorted = [...sum.txs].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

    const monthLabel = S.formatMonthLabel(ui.ym);
    const generatedOn = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

    const html = `
      <div class="pr-header">
        <div>
          <div class="pr-brand"><span>₹</span> My Expenses</div>
          <div style="font-size:13px;font-weight:700;margin-top:2px;">Monthly Summary Report — ${esc(monthLabel)}</div>
          <div style="font-size:10.5px;color:#475569;">Account Scope: ${esc(getActiveAccountLabel())}</div>
        </div>
        <div class="pr-meta">
          <div>Generated on ${esc(generatedOn)}</div>
          <div>Private Local Export · INR</div>
        </div>
      </div>

      <div class="pr-kpi-grid">
        <div class="pr-kpi">
          <span>Total Income</span>
          <strong class="pr-pos">${esc(S.formatINR(sum.totalIncome))}</strong>
        </div>
        <div class="pr-kpi">
          <span>Total Expenses</span>
          <strong class="pr-neg">${esc(S.formatINR(sum.totalExpense))}</strong>
        </div>
        <div class="pr-kpi">
          <span>Net Savings</span>
          <strong class="${sum.net < 0 ? "pr-neg" : "pr-pos"}">${esc(S.formatINR(sum.net, { signed: true }))}</strong>
        </div>
        <div class="pr-kpi">
          <span>Budget Used</span>
          <strong>${sum.hasBudget ? `${Math.round(sum.pct)}% of ${esc(S.formatINR(sum.budget))}` : "Not Set"}</strong>
        </div>
      </div>

      <div class="pr-two-col">
        <div class="pr-section">
          <h3>Category Breakdown (Expenses)</h3>
          ${catBd.length === 0 ? `<p style="color:#64748B;">No expenses recorded for this month.</p>` : `
          <table class="pr-table">
            <thead><tr><th>Category</th><th class="pr-right">Count</th><th class="pr-right">Share</th><th class="pr-right">Amount</th></tr></thead>
            <tbody>
              ${catBd.map((r) => `<tr><td>${esc(r.name)}</td><td class="pr-right">${r.count}</td><td class="pr-right">${r.share.toFixed(1)}%</td><td class="pr-right">${esc(S.formatINR(r.amount))}</td></tr>`).join("")}
            </tbody>
          </table>`}
        </div>

        <div class="pr-section">
          <h3>Payment Methods (Expenses)</h3>
          ${payBd.length === 0 ? `<p style="color:#64748B;">No payment data for this month.</p>` : `
          <table class="pr-table">
            <thead><tr><th>Method</th><th class="pr-right">Count</th><th class="pr-right">Share</th><th class="pr-right">Amount</th></tr></thead>
            <tbody>
              ${payBd.map((r) => `<tr><td>${esc(r.name)}</td><td class="pr-right">${r.count}</td><td class="pr-right">${r.share.toFixed(1)}%</td><td class="pr-right">${esc(S.formatINR(r.amount))}</td></tr>`).join("")}
            </tbody>
          </table>`}
        </div>
      </div>

      <div class="pr-two-col">
        <div class="pr-section">
          <h3>Account Balances (Current)</h3>
          <table class="pr-table">
            <thead><tr><th>Account</th><th>Type</th><th class="pr-right">Balance</th></tr></thead>
            <tbody>
              ${balances.map((a) => `<tr><td>${esc(a.name)}</td><td>${esc(a.type.replace("_", " "))}</td><td class="pr-right">${esc(S.formatINR(a.balance))}</td></tr>`).join("")}
            </tbody>
          </table>
        </div>
        <div class="pr-section">
          <h3>Udhar Snapshot (Friends)</h3>
          <table class="pr-table">
            <tbody>
              <tr><td>To Receive (Lent)</td><td class="pr-right pr-pos">${esc(S.formatINR(udharSum.toReceive))}</td></tr>
              <tr><td>To Pay (Borrowed)</td><td class="pr-right pr-neg">${esc(S.formatINR(udharSum.toPay))}</td></tr>
              <tr><td><strong>Net Udhar Position</strong></td><td class="pr-right"><strong>${esc(S.formatINR(udharSum.net, { signed: true }))}</strong></td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="pr-section pr-section-tx">
        <h3>Transactions (${txSorted.length})</h3>
        ${txSorted.length === 0 ? `<p style="color:#64748B;">No transactions recorded for ${esc(monthLabel)}.</p>` : `
        <table class="pr-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Description</th>
              <th>Category</th>
              <th>Account</th>
              <th>Method</th>
              <th class="pr-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${txSorted.map((t) => {
              const cat = catMap[t.categoryId];
              const acc = accMap[t.accountId];
              const meth = methMap[t.paymentMethod];
              return `<tr>
                <td>${esc(t.date)}</td>
                <td>${esc(t.title || (cat ? cat.name : ""))}</td>
                <td>${esc(cat ? cat.name : "")}</td>
                <td>${esc(acc ? acc.name : "")}</td>
                <td>${esc(meth ? meth.short : "")}</td>
                <td class="pr-right ${t.type === "income" ? "pr-pos" : "pr-neg"}">${t.type === "income" ? "+" : "-"}${esc(S.formatINR(t.amount))}</td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>`}
      </div>

      <div class="pr-footer">
        <span>My Expenses · Personal Finance Summary</span>
        <span>All amounts in Indian Rupees (₹ INR)</span>
      </div>
    `;

    const reportEl = document.getElementById("printReport");
    if (reportEl) reportEl.innerHTML = html;

    const previewEl = document.getElementById("pdfPreviewBody");
    const previewModal = document.getElementById("pdfPreviewModal");
    if (previewEl && previewModal && typeof previewModal.showModal === "function") {
      document.getElementById("pdfPreviewTitle").textContent = `Monthly PDF Preview — ${monthLabel}`;
      previewEl.innerHTML = html;
      previewModal.showModal();
    } else {
      triggerBrowserPrint();
    }
  }

  function triggerBrowserPrint() {
    const prevTitle = document.title;
    document.title = `My-Expenses-Summary-${ui.ym}`;
    window.print();
    setTimeout(() => { document.title = prevTitle; }, 600);
  }

  // ---- ADD / EDIT TRANSACTION MODAL ----
  function renderModalCatChips() {
    const cats = S.getCategories(ui.txType);
    if (!cats.some((c) => c.id === ui.txCategoryId)) {
      ui.txCategoryId = cats[0] ? cats[0].id : (ui.txType === "income" ? "other_inc" : "other_exp");
    }
    const grid = document.getElementById("txCatChips");
    grid.innerHTML = cats.map((c) => `
      <button type="button" class="cat-chip ${ui.txCategoryId === c.id ? "selected" : ""}" data-chip-cat="${esc(c.id)}">
        <span style="color:${esc(c.color)};display:grid;place-items:center;">${window.svgIcon(c.icon, 16)}</span>
        <span>${esc(c.name)}</span>
      </button>`).join("");
    grid.querySelectorAll("[data-chip-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.txCategoryId = btn.dataset.chipCat;
        renderModalCatChips();
      });
    });
  }

  function refreshTxMethodChips() {
    renderMethodChips("txMethodChips", ui.txPaymentMethod, (mid) => {
      ui.txPaymentMethod = mid;
      refreshTxMethodChips();
    });
  }

  function setModalType(type) {
    ui.txType = type === "income" ? "income" : "expense";
    document.getElementById("txTypeExpense").classList.toggle("active", ui.txType === "expense");
    document.getElementById("txTypeIncome").classList.toggle("active", ui.txType === "income");
    renderModalCatChips();
  }

  function openAddModal(defaultType = "expense") {
    ui.editingId = null;
    ui.txPaymentMethod = "upi";
    document.getElementById("txModalTitle").textContent = defaultType === "income" ? "Add Income" : "Add Expense";
    document.getElementById("txSubmitBtn").textContent = "Save Entry";
    document.getElementById("txModalDeleteBtn").classList.add("hidden");
    document.getElementById("txAmount").value = "";
    document.getElementById("txDate").value = ui.ym === S.currentMonthKey() ? S.todayISO() : `${ui.ym}-01`;
    document.getElementById("txTitle").value = "";
    document.getElementById("txTags").value = "";
    document.getElementById("txNote").value = "";
    document.getElementById("txFormError").classList.add("hidden");
    populateAccountSelect("txAccount", getDefaultModalAccountId());
    refreshTxMethodChips();
    ui.txCategoryId = defaultType === "income" ? "salary" : "food";
    setModalType(defaultType);

    document.getElementById("txModal").showModal();
    setTimeout(() => document.getElementById("txAmount").focus(), 40);
  }

  function openEditModal(id) {
    const tx = S.getState().transactions.find((t) => t.id === id);
    if (!tx) return;
    ui.editingId = tx.id;
    ui.txCategoryId = tx.categoryId;
    ui.txPaymentMethod = tx.paymentMethod || "upi";
    document.getElementById("txModalTitle").textContent = "Edit Entry";
    document.getElementById("txSubmitBtn").textContent = "Save Changes";
    document.getElementById("txModalDeleteBtn").classList.remove("hidden");
    document.getElementById("txAmount").value = tx.amount;
    document.getElementById("txDate").value = tx.date;
    document.getElementById("txTitle").value = tx.title || "";
    document.getElementById("txTags").value = (tx.tags || []).join(", ");
    document.getElementById("txNote").value = tx.note || "";
    document.getElementById("txFormError").classList.add("hidden");
    populateAccountSelect("txAccount", tx.accountId);
    refreshTxMethodChips();
    setModalType(tx.type);

    document.getElementById("txModal").showModal();
  }

  // ---- Connectivity indicator ----
  function updateOnlineStatus() {
    const offline = !navigator.onLine;
    document.getElementById("offlineChip").classList.toggle("hidden", !offline);
    document.getElementById("sidebarOfflineStatus").textContent = offline
      ? "Offline mode · Saved locally"
      : "Saved on this device";
  }

  // ---- Bind Events ----
  function init() {
    hydrateIcons();
    syncThemeControls();
    updateOnlineStatus();

    window.addEventListener("online", updateOnlineStatus);
    window.addEventListener("offline", updateOnlineStatus);

    // Nav tabs
    document.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => setView(btn.dataset.view));
    });
    document.querySelectorAll("[data-goto]").forEach((btn) => {
      btn.addEventListener("click", () => setView(btn.dataset.goto));
    });

    // Account Switcher
    document.getElementById("accountSwitcher").addEventListener("change", (e) => {
      ui.accountId = e.target.value;
      renderCurrentView();
    });

    // Month switcher
    document.getElementById("prevMonthBtn").addEventListener("click", () => {
      ui.ym = S.shiftMonth(ui.ym, -1);
      renderCurrentView();
    });
    document.getElementById("nextMonthBtn").addEventListener("click", () => {
      ui.ym = S.shiftMonth(ui.ym, 1);
      renderCurrentView();
    });
    document.getElementById("monthLabelBtn").addEventListener("click", () => {
      ui.ym = S.currentMonthKey();
      renderCurrentView();
      showToast(`Jumped to ${S.formatMonthLabel(ui.ym, true)}`);
    });

    // Print PDF Summary triggers (opens live preview modal first)
    ["topbarPrintBtn", "historyPdfBtn", "insightsPdfBtn", "settingsPrintPdfBtn"].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) btn.addEventListener("click", printMonthlySummary);
    });
    const confirmPrintBtn = document.getElementById("confirmPrintPdfBtn");
    if (confirmPrintBtn) {
      confirmPrintBtn.addEventListener("click", () => {
        const dlg = document.getElementById("pdfPreviewModal");
        if (dlg && dlg.open) dlg.close();
        setTimeout(triggerBrowserPrint, 80);
      });
    }

    // Theme toggles
    ["sidebarThemeBtn", "mobileThemeBtn"].forEach((id) => {
      document.getElementById(id).addEventListener("click", () => {
        window.ThemeManager.toggle();
        syncThemeControls();
      });
    });
    document.getElementById("prefDarkToggle").addEventListener("change", (e) => {
      window.ThemeManager.set(e.target.checked ? "dark" : "light");
      syncThemeControls();
    });

    // Decimals toggle
    document.getElementById("prefDecimalsToggle").addEventListener("change", (e) => {
      S.setShowDecimals(e.target.checked);
      renderSettings();
      showToast(e.target.checked ? "Showing paise (.00)" : "Showing rounded rupees");
    });

    // Quick Add triggers
    ["sidebarAddBtn", "overviewAddBtn", "mobileFabAdd"].forEach((id) => {
      document.getElementById(id).addEventListener("click", () => {
        if (ui.view === "udhar" && id === "mobileFabAdd") openUdharModal("lent");
        else openAddModal("expense");
      });
    });
    document.getElementById("budgetStripEditBtn").addEventListener("click", () => setView("budget"));

    // Keyboard shortcut: press N to add entry quickly
    document.addEventListener("keydown", (e) => {
      if (e.key.toLowerCase() === "n" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = (document.activeElement?.tagName || "").toLowerCase();
        if (tag === "input" || tag === "textarea" || tag === "select") return;
        if (document.querySelector("dialog[open]")) return;
        e.preventDefault();
        openAddModal("expense");
      }
    });

    // Dialog close buttons & backdrop light dismiss
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => document.getElementById(btn.dataset.closeModal).close());
    });
    document.querySelectorAll("dialog.modal").forEach((dlg) => {
      dlg.addEventListener("click", (e) => {
        if (e.target === dlg) dlg.close();
      });
    });

    // Transaction Modal
    document.getElementById("txTypeExpense").addEventListener("click", () => setModalType("expense"));
    document.getElementById("txTypeIncome").addEventListener("click", () => setModalType("income"));
    document.getElementById("txModalDeleteBtn").addEventListener("click", () => {
      if (!ui.editingId) return;
      const id = ui.editingId;
      document.getElementById("txModal").close();
      handleDeleteTx(id);
    });

    document.getElementById("txForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const errEl = document.getElementById("txFormError");
      const amount = Number(document.getElementById("txAmount").value);
      const date = document.getElementById("txDate").value;
      if (!Number.isFinite(amount) || amount <= 0) {
        errEl.textContent = "Please enter an amount greater than ₹0.";
        errEl.classList.remove("hidden");
        return;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        errEl.textContent = "Please pick a valid date.";
        errEl.classList.remove("hidden");
        return;
      }
      errEl.classList.add("hidden");

      const tags = document.getElementById("txTags").value
        .split(",")
        .map((g) => g.trim().toLowerCase().replace(/^#+/, ""))
        .filter(Boolean);

      const payload = {
        type: ui.txType,
        amount,
        date,
        title: document.getElementById("txTitle").value,
        categoryId: ui.txCategoryId,
        paymentMethod: ui.txPaymentMethod,
        accountId: document.getElementById("txAccount").value,
        tags,
        note: document.getElementById("txNote").value,
      };

      if (ui.editingId) {
        S.updateTransaction(ui.editingId, payload);
        showToast("Entry updated");
      } else {
        S.addTransaction(payload);
        ui.ym = date.slice(0, 7);
        showToast(ui.txType === "income" ? "Income added" : "Expense added");
      }
      document.getElementById("txModal").close();
      renderCurrentView();
    });

    // History filters
    document.getElementById("filterSearch").addEventListener("input", (e) => {
      ui.filters.search = e.target.value;
      renderHistoryListOnly();
    });
    document.getElementById("filterType").addEventListener("change", (e) => {
      ui.filters.type = e.target.value;
      renderHistoryListOnly();
    });
    document.getElementById("filterCategory").addEventListener("change", (e) => {
      ui.filters.category = e.target.value;
      renderHistoryListOnly();
    });
    document.getElementById("filterMethod").addEventListener("change", (e) => {
      ui.filters.method = e.target.value;
      renderHistoryListOnly();
    });
    document.getElementById("filterScope").addEventListener("change", (e) => {
      ui.filters.scope = e.target.value;
      document.getElementById("customRangeRow").classList.toggle("hidden", e.target.value !== "custom");
      renderHistoryListOnly();
    });
    document.getElementById("filterTag").addEventListener("change", (e) => {
      ui.filters.tag = e.target.value;
      renderHistoryListOnly();
    });
    document.getElementById("filterSort").addEventListener("change", (e) => {
      ui.filters.sort = e.target.value;
      renderHistoryListOnly();
    });
    document.getElementById("filterFrom").addEventListener("change", (e) => {
      ui.filters.from = e.target.value;
      renderHistoryListOnly();
    });
    document.getElementById("filterTo").addEventListener("change", (e) => {
      ui.filters.to = e.target.value;
      renderHistoryListOnly();
    });
    document.getElementById("clearFiltersBtn").addEventListener("click", () => {
      ui.filters = { search: "", type: "all", category: "all", method: "all", scope: "month", tag: "all", sort: "newest", from: "", to: "" };
      renderHistory();
    });
    document.getElementById("historyExportCsvBtn").addEventListener("click", () => {
      const scope = ui.filters.scope === "month" ? "month" : "all";
      downloadFile(`my-expenses-${scope === "month" ? ui.ym : "all"}.csv`, S.buildCSV(scope, ui.ym, ui.accountId), "text/csv;charset=utf-8");
      showToast("CSV exported");
    });

    // Udhar controls
    document.getElementById("udharAddBtn").addEventListener("click", () => openUdharModal("lent"));
    document.getElementById("udharKindLent").addEventListener("click", () => setUdharModalKind("lent"));
    document.getElementById("udharKindBorrowed").addEventListener("click", () => setUdharModalKind("borrowed"));
    document.getElementById("udharSearch").addEventListener("input", (e) => {
      ui.udharFilters.search = e.target.value;
      renderUdhar();
    });
    document.getElementById("udharKindFilter").addEventListener("change", (e) => {
      ui.udharFilters.kind = e.target.value;
      renderUdhar();
    });
    document.getElementById("udharStatusFilter").addEventListener("change", (e) => {
      ui.udharFilters.status = e.target.value;
      renderUdhar();
    });
    document.getElementById("udharExportCsvBtn").addEventListener("click", () => {
      downloadFile(`my-expenses-udhar-${S.todayISO()}.csv`, S.buildUdharCSV(), "text/csv;charset=utf-8");
      showToast("Udhar CSV exported");
    });
    document.getElementById("udharDeleteBtn").addEventListener("click", () => {
      if (!ui.udharEditingId) return;
      const removed = S.deleteUdhar(ui.udharEditingId);
      document.getElementById("udharModal").close();
      renderUdhar();
      if (removed) {
        showToast("Udhar record deleted", {
          undoLabel: "Undo",
          onUndo: () => {
            S.restoreUdhar(removed);
            renderUdhar();
            showToast("Udhar record restored");
          },
        });
      }
    });
    document.getElementById("udharForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const errEl = document.getElementById("udharFormError");
      const person = document.getElementById("udharPerson").value.trim();
      const amount = Number(document.getElementById("udharAmount").value);
      if (!person) {
        errEl.textContent = "Please enter the person's name.";
        errEl.classList.remove("hidden");
        return;
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        errEl.textContent = "Please enter an amount greater than ₹0.";
        errEl.classList.remove("hidden");
        return;
      }
      errEl.classList.add("hidden");
      const payload = {
        kind: ui.udharKind,
        person,
        amount,
        date: document.getElementById("udharDate").value || S.todayISO(),
        dueDate: document.getElementById("udharDueDate").value || "",
        accountId: document.getElementById("udharAccount").value,
        paymentMethod: ui.udharPaymentMethod,
        note: document.getElementById("udharNote").value,
      };
      if (ui.udharEditingId) {
        S.updateUdhar(ui.udharEditingId, payload);
        showToast("Udhar record updated");
      } else {
        S.addUdhar(payload);
        showToast("Udhar record added");
      }
      document.getElementById("udharModal").close();
      renderUdhar();
    });
    document.getElementById("udharPayForm").addEventListener("submit", (e) => {
      e.preventDefault();
      if (!ui.udharPayId) return;
      const amt = Number(document.getElementById("udharPayAmount").value);
      if (!Number.isFinite(amt) || amt <= 0) return;
      const updated = S.settleUdhar(ui.udharPayId, amt);
      document.getElementById("udharPayModal").close();
      renderUdhar();
      if (updated) {
        const done = updated.settledAmount >= updated.amount - 0.005;
        showToast(done ? "Marked as settled!" : `Recorded ${S.formatINR(amt)} repayment`);
      }
    });

    // Budget forms
    document.getElementById("defaultBudgetForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const raw = document.getElementById("defaultBudgetInput").value;
      S.setDefaultBudget(raw === "" ? 0 : Number(raw));
      renderBudget();
      showToast("Default monthly budget saved");
    });
    document.getElementById("overrideBudgetForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const raw = document.getElementById("overrideBudgetInput").value.trim();
      S.setMonthBudgetOverride(ui.ym, raw === "" ? null : Number(raw));
      renderBudget();
      showToast(raw === "" ? "Reverted to default budget" : `Custom limit saved for ${S.formatMonthLabel(ui.ym, true)}`);
    });
    document.getElementById("clearOverrideBtn").addEventListener("click", () => {
      S.setMonthBudgetOverride(ui.ym, null);
      renderBudget();
      showToast("Reverted to default budget");
    });

    // New Account form
    document.getElementById("newAccountForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const errEl = document.getElementById("accFormError");
      const nameInput = document.getElementById("newAccName");
      const typeInput = document.getElementById("newAccType");
      const openInput = document.getElementById("newAccOpening");
      const res = S.addAccount({
        name: nameInput.value,
        type: typeInput.value,
        openingBalance: openInput.value === "" ? 0 : Number(openInput.value),
        color: ui.newAccColor,
      });
      if (res.error) {
        errEl.textContent = res.error;
        errEl.classList.remove("hidden");
        return;
      }
      errEl.classList.add("hidden");
      nameInput.value = "";
      openInput.value = "";
      renderAccountSwitcher();
      renderSettings();
      showToast(`Account "${res.account.name}" added`);
    });

    // Category Manager
    document.getElementById("catTabExpense").addEventListener("click", () => {
      ui.catManagerType = "expense";
      renderCategoryManager();
    });
    document.getElementById("catTabIncome").addEventListener("click", () => {
      ui.catManagerType = "income";
      renderCategoryManager();
    });
    document.getElementById("newCategoryForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const errEl = document.getElementById("catFormError");
      const nameInput = document.getElementById("newCatName");
      const res = S.addCategory({
        name: nameInput.value,
        type: ui.catManagerType,
        color: ui.newCatColor,
        icon: ui.newCatIcon,
      });
      if (res.error) {
        errEl.textContent = res.error;
        errEl.classList.remove("hidden");
        return;
      }
      errEl.classList.add("hidden");
      nameInput.value = "";
      renderCategoryManager();
      showToast(`Category "${res.category.name}" added`);
    });

    // Exports & Backup
    document.getElementById("exportMonthCsvBtn").addEventListener("click", () => {
      downloadFile(`my-expenses-${ui.ym}.csv`, S.buildCSV("month", ui.ym, ui.accountId), "text/csv;charset=utf-8");
      showToast(`Exported ${S.formatMonthLabel(ui.ym, true)} CSV`);
    });
    document.getElementById("exportAllCsvBtn").addEventListener("click", () => {
      downloadFile(`my-expenses-all-${S.todayISO()}.csv`, S.buildCSV("all", null, "all"), "text/csv;charset=utf-8");
      showToast("Exported all entries as CSV");
    });
    document.getElementById("exportJsonBtn").addEventListener("click", () => {
      downloadFile(`my-expenses-backup-${S.todayISO()}.json`, S.exportJSON(), "application/json");
      showToast("Full JSON backup saved");
    });

    // Import JSON backup
    document.getElementById("importJsonInput").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const res = S.parseBackup(String(reader.result || ""));
        if (res.error) {
          showToast(res.error, { kind: "error", duration: 4000 });
          return;
        }
        ui.pendingImport = res.normalized;
        ui.importMode = "merge";
        document.getElementById("importModeMerge").classList.add("active");
        document.getElementById("importModeReplace").classList.remove("active");
        document.getElementById("importModeHint").textContent = "Adds new entries, accounts, Udhar, and categories without deleting what you already have.";
        document.getElementById("importSummaryText").textContent =
          `Found ${res.normalized.transactions.length} entries, ${res.normalized.accounts.length} accounts, and ${(res.normalized.udhar || []).length} Udhar records. How would you like to import them?`;
        document.getElementById("importModal").showModal();
      };
      reader.readAsText(file);
    });

    document.getElementById("importModeMerge").addEventListener("click", () => {
      ui.importMode = "merge";
      document.getElementById("importModeMerge").classList.add("active");
      document.getElementById("importModeReplace").classList.remove("active");
      document.getElementById("importModeHint").textContent = "Adds new entries, accounts, Udhar, and categories without deleting what you already have.";
    });
    document.getElementById("importModeReplace").addEventListener("click", () => {
      ui.importMode = "replace";
      document.getElementById("importModeReplace").classList.add("active");
      document.getElementById("importModeMerge").classList.remove("active");
      document.getElementById("importModeHint").textContent = "Warning: replaces all current data on this device with the backup file.";
    });
    document.getElementById("confirmImportBtn").addEventListener("click", () => {
      if (!ui.pendingImport) return;
      S.importData(ui.pendingImport, ui.importMode);
      ui.pendingImport = null;
      document.getElementById("importModal").close();
      renderCurrentView();
      showToast(ui.importMode === "replace" ? "Backup restored" : "Backup merged successfully");
    });

    // Clear All Data modal
    const clearConfirmInput = document.getElementById("clearConfirmInput");
    const confirmClearBtn = document.getElementById("confirmClearBtn");
    document.getElementById("openClearDataBtn").addEventListener("click", () => {
      clearConfirmInput.value = "";
      confirmClearBtn.disabled = true;
      document.getElementById("clearDataModal").showModal();
    });
    clearConfirmInput.addEventListener("input", () => {
      confirmClearBtn.disabled = clearConfirmInput.value.trim() !== "DELETE";
    });
    document.getElementById("clearDataForm").addEventListener("submit", (e) => {
      e.preventDefault();
      if (clearConfirmInput.value.trim() !== "DELETE") return;
      S.clearAll();
      document.getElementById("clearDataModal").close();
      ui.ym = S.currentMonthKey();
      ui.accountId = "all";
      renderCurrentView();
      showToast("All local data cleared");
    });

    // PWA Install Prompt
    let deferredPrompt = null;
    const topInstall = document.getElementById("topbarInstallBtn");
    const settingsInstall = document.getElementById("settingsInstallBtn");
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredPrompt = e;
      topInstall.classList.remove("hidden");
      settingsInstall.classList.remove("hidden");
    });
    const runInstall = async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      topInstall.classList.add("hidden");
      settingsInstall.classList.add("hidden");
    };
    topInstall.addEventListener("click", runInstall);
    settingsInstall.addEventListener("click", runInstall);

    // Register Service Worker for offline app shell
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }

    // Initial render
    renderCurrentView();

    const params = new URLSearchParams(location.search);
    const quickNew = params.get("new");
    if (quickNew === "expense" || quickNew === "income") {
      history.replaceState({}, "", location.pathname);
      openAddModal(quickNew);
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();

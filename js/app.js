/* My Expenses — Main dashboard controller */
(function () {
  const S = window.ExpenseStore;

  const VIEW_META = {
    overview: { title: "Overview", subtitle: "Your monthly spending at a glance" },
    history: { title: "Transactions", subtitle: "Search, filter, edit, or export your entries" },
    insights: { title: "Insights", subtitle: "See where your money really goes" },
    budget: { title: "Budget", subtitle: "Control your monthly limit and daily safe spend" },
    settings: { title: "Categories & Data", subtitle: "Custom categories, appearance, and backups" },
  };

  const ui = {
    view: "overview",
    ym: S.currentMonthKey(),
    catManagerType: "expense",
    newCatColor: S.COLORS[0],
    newCatIcon: "tag",
    // Transaction modal state
    editingId: null,
    txType: "expense",
    txCategoryId: "food",
    // Import modal state
    pendingImport: null,
    importMode: "merge",
    // History filters
    filters: {
      search: "",
      type: "all",
      category: "all",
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
    renderMonthPicker();
    if (ui.view === "overview") renderOverview();
    else if (ui.view === "history") renderHistory();
    else if (ui.view === "insights") renderInsights();
    else if (ui.view === "budget") renderBudget();
    else if (ui.view === "settings") renderSettings();
  }

  // ---- Shared Transaction Row HTML ----
  function txRowHTML(tx, catMap) {
    const cat = catMap[tx.categoryId] || { name: "Other", icon: "box", color: "#94A3B8" };
    const title = tx.title || cat.name;
    const isIncome = tx.type === "income";
    const bgTint = `${cat.color}22`;
    const tagsHtml = (tx.tags || []).map((g) => `<span class="tx-tag">#${esc(g)}</span>`).join("");
    const noteHtml = tx.note ? `<span style="color:var(--text-muted)">· ${esc(tx.note)}</span>` : "";

    return `
      <div class="tx-row" data-tx-id="${esc(tx.id)}">
        <div class="tx-cat-icon" style="background:${esc(bgTint)};color:${esc(cat.color)};">
          ${window.svgIcon(cat.icon, 19)}
        </div>
        <div class="tx-info">
          <div class="tx-title-line">
            <span class="tx-title">${esc(title)}</span>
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
    const sum = S.getMonthSummary(ui.ym);
    const catMap = S.getCategoryMap();
    const expCount = sum.txs.filter((t) => t.type === "expense").length;
    const incCount = sum.txs.filter((t) => t.type === "income").length;

    // Status Banner
    const bannerHost = document.getElementById("overviewBannerHost");
    if (sum.hasBudget && sum.pct >= 100) {
      bannerHost.innerHTML = `
        <div class="status-banner danger">
          <div class="status-banner-content">
            ${window.svgIcon("alert", 19)}
            <span><strong>Budget exceeded!</strong> You've spent <strong>${esc(S.formatINR(Math.abs(sum.remaining)))}</strong> over your ${esc(S.formatINR(sum.budget))} monthly limit.</span>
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
      safeEl.textContent = `₹0 / day`;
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
    const breakdown = S.getCategoryBreakdown(ui.ym, "expense");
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

    const dailySeries = S.getDailyExpenseSeries(ui.ym);
    const budgetPerDay = sum.hasBudget ? sum.budget / sum.totalDays : 0;
    window.Charts.renderDailyBars(
      document.getElementById("overviewDailyChart"),
      dailySeries,
      budgetPerDay
    );

    // Recent transactions (latest 6 for selected month)
    const recentHost = document.getElementById("recentTxHost");
    const sorted = [...sum.txs].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).slice(0, 6);
    if (sorted.length === 0) {
      recentHost.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${window.svgIcon("wallet", 26)}</div>
          <h3>No entries for ${esc(S.formatMonthLabel(ui.ym, true))}</h3>
          <p>Your tracker starts completely clean. Add your first expense or income to see charts, balance, and daily safe-to-spend come alive.</p>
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
      recentHost.innerHTML = `<div class="tx-list">${sorted.map((t) => txRowHTML(t, catMap)).join("")}</div>`;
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
    const f = ui.filters;
    const q = f.search.trim().toLowerCase();

    const today = S.todayISO();
    const last30Cutoff = (() => {
      const d = new Date();
      d.setDate(d.getDate() - 29);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    })();

    let list = S.getState().transactions.filter((t) => {
      if (f.scope === "month" && !t.date.startsWith(ui.ym)) return false;
      if (f.scope === "last30" && (t.date < last30Cutoff || t.date > today)) return false;
      if (f.scope === "custom") {
        if (f.from && t.date < f.from) return false;
        if (f.to && t.date > f.to) return false;
      }
      if (f.type !== "all" && t.type !== f.type) return false;
      if (f.category !== "all" && t.categoryId !== f.category) return false;
      if (f.tag !== "all" && !(t.tags || []).includes(f.tag)) return false;
      if (q) {
        const cat = catMap[t.categoryId];
        const hay = `${t.title} ${t.note} ${cat ? cat.name : ""} ${(t.tags || []).join(" ")} ${t.amount}`.toLowerCase();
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
    const list = getFilteredTransactions();
    const sumExp = list.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
    const sumInc = list.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const net = sumInc - sumExp;

    document.getElementById("filterSummary").innerHTML = `
      <span>Showing <strong>${list.length}</strong> entr${list.length === 1 ? "y" : "ies"}</span>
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
            : "Try changing your search query, month, or filters."}</p>
          <div class="empty-actions">
            <button type="button" class="btn btn-primary btn-sm" id="histEmptyAddBtn">${window.svgIcon("plus", 15)} Add Entry</button>
          </div>
        </div>`;
      document.getElementById("histEmptyAddBtn").addEventListener("click", () => openAddModal("expense"));
      return;
    }

    // Group by date when sorted chronologically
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
            <div class="tx-list">${g.items.map((t) => txRowHTML(t, catMap)).join("")}</div>
          </div>`;
      }).join("");
    } else {
      host.innerHTML = `<div class="tx-list">${list.map((t) => txRowHTML(t, catMap)).join("")}</div>`;
    }

    bindTxActions(host);
  }

  function renderHistory() {
    populateFilterDropdowns();
    renderHistoryListOnly();
  }

  // ---- INSIGHTS ----
  function renderInsights() {
    const ins = S.getInsights(ui.ym);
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

    const momVal = ins.momDelta === null
      ? "—"
      : `${ins.momDelta > 0 ? "+" : ""}${Math.round(ins.momDelta)}%`;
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

    document.getElementById("insightsCardsHost").innerHTML = `
      <article class="card insight-card">
        <div class="insight-label">${window.svgIcon("flame", 15)} Top Category</div>
        <div class="insight-value">${esc(topVal)}</div>
        <div class="insight-detail">${esc(topDetail)}</div>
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
        <div class="insight-label">${window.svgIcon("sparkles", 15)} Spending Pattern</div>
        <div class="insight-value">${esc(wkVal)}</div>
        <div class="insight-detail">${esc(wkDetail)}</div>
      </article>
      <article class="card insight-card">
        <div class="insight-label">${window.svgIcon("wallet", 15)} Savings Rate</div>
        <div class="insight-value tabular" style="color:${ins.savingsRate === null ? "var(--text)" : ins.savingsRate < 0 ? "var(--expense)" : "var(--accent)"}">${esc(saveVal)}</div>
        <div class="insight-detail">${esc(saveDetail)}</div>
      </article>
    `;

    // 6-month chart
    window.Charts.renderSixMonthBars(
      document.getElementById("sixMonthChart"),
      S.getSixMonthSeries(ui.ym)
    );

    // Category Breakdown rows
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
  }

  // ---- BUDGET ----
  function renderBudget() {
    const state = S.getState();
    const sum = S.getMonthSummary(ui.ym);
    const mName = S.formatMonthLabel(ui.ym);

    document.getElementById("defaultBudgetInput").value = state.budget.monthlyLimit > 0 ? state.budget.monthlyLimit : "";
    document.getElementById("overrideMonthName").textContent = mName;
    document.getElementById("overrideBudgetInput").value = sum.isCustomOverride ? state.budget.overrides[ui.ym] : "";
    document.getElementById("clearOverrideBtn").classList.toggle("hidden", !sum.isCustomOverride);
    document.getElementById("calcSub").textContent = `Live breakdown for ${mName}`;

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

  // ---- SETTINGS & CATEGORIES ----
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

    // Color swatches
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

    // Icon choices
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
    renderCategoryManager();
    syncThemeControls();
    const showDec = S.getState().settings.showDecimals;
    document.getElementById("prefDecimalsToggle").checked = showDec;
    document.getElementById("currencyPreview").textContent = S.formatINR(124500, { decimals: showDec });
    const count = S.getState().transactions.length;
    document.getElementById("dataCountSub").textContent = `${count} transaction${count === 1 ? "" : "s"} stored locally on this device`;
  }

  // ---- ADD / EDIT MODAL ----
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

  function setModalType(type) {
    ui.txType = type === "income" ? "income" : "expense";
    document.getElementById("txTypeExpense").classList.toggle("active", ui.txType === "expense");
    document.getElementById("txTypeIncome").classList.toggle("active", ui.txType === "income");
    renderModalCatChips();
  }

  function openAddModal(defaultType = "expense") {
    ui.editingId = null;
    document.getElementById("txModalTitle").textContent = defaultType === "income" ? "Add Income" : "Add Expense";
    document.getElementById("txSubmitBtn").textContent = "Save Entry";
    document.getElementById("txModalDeleteBtn").classList.add("hidden");
    document.getElementById("txAmount").value = "";
    document.getElementById("txDate").value = ui.ym === S.currentMonthKey() ? S.todayISO() : `${ui.ym}-01`;
    document.getElementById("txTitle").value = "";
    document.getElementById("txTags").value = "";
    document.getElementById("txNote").value = "";
    document.getElementById("txFormError").classList.add("hidden");
    ui.txCategoryId = defaultType === "income" ? "salary" : "food";
    setModalType(defaultType);

    const dlg = document.getElementById("txModal");
    dlg.showModal();
    setTimeout(() => document.getElementById("txAmount").focus(), 40);
  }

  function openEditModal(id) {
    const tx = S.getState().transactions.find((t) => t.id === id);
    if (!tx) return;
    ui.editingId = tx.id;
    ui.txCategoryId = tx.categoryId;
    document.getElementById("txModalTitle").textContent = "Edit Entry";
    document.getElementById("txSubmitBtn").textContent = "Save Changes";
    document.getElementById("txModalDeleteBtn").classList.remove("hidden");
    document.getElementById("txAmount").value = tx.amount;
    document.getElementById("txDate").value = tx.date;
    document.getElementById("txTitle").value = tx.title || "";
    document.getElementById("txTags").value = (tx.tags || []).join(", ");
    document.getElementById("txNote").value = tx.note || "";
    document.getElementById("txFormError").classList.add("hidden");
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

    // Nav tabs (sidebar + mobile bottom + data-goto buttons)
    document.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => setView(btn.dataset.view));
    });
    document.querySelectorAll("[data-goto]").forEach((btn) => {
      btn.addEventListener("click", () => setView(btn.dataset.goto));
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
      document.getElementById(id).addEventListener("click", () => openAddModal("expense"));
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

    // Transaction Modal controls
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
        tags,
        note: document.getElementById("txNote").value,
      };

      if (ui.editingId) {
        S.updateTransaction(ui.editingId, payload);
        showToast("Entry updated");
      } else {
        S.addTransaction(payload);
        // Jump to entry's month so user immediately sees it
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
      ui.filters = { search: "", type: "all", category: "all", scope: "month", tag: "all", sort: "newest", from: "", to: "" };
      renderHistory();
    });
    document.getElementById("historyExportCsvBtn").addEventListener("click", () => {
      const scope = ui.filters.scope === "month" ? "month" : "all";
      downloadFile(`my-expenses-${scope === "month" ? ui.ym : "all"}.csv`, S.buildCSV(scope, ui.ym), "text/csv;charset=utf-8");
      showToast("CSV exported");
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
      downloadFile(`my-expenses-${ui.ym}.csv`, S.buildCSV("month", ui.ym), "text/csv;charset=utf-8");
      showToast(`Exported ${S.formatMonthLabel(ui.ym, true)} CSV`);
    });
    document.getElementById("exportAllCsvBtn").addEventListener("click", () => {
      downloadFile(`my-expenses-all-${S.todayISO()}.csv`, S.buildCSV("all"), "text/csv;charset=utf-8");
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
        document.getElementById("importModeHint").textContent = "Adds new entries and categories without deleting what you already have.";
        document.getElementById("importSummaryText").textContent =
          `Found ${res.normalized.transactions.length} transaction(s) and ${res.normalized.categories.length} categories in this backup. How would you like to import them?`;
        document.getElementById("importModal").showModal();
      };
      reader.readAsText(file);
    });

    document.getElementById("importModeMerge").addEventListener("click", () => {
      ui.importMode = "merge";
      document.getElementById("importModeMerge").classList.add("active");
      document.getElementById("importModeReplace").classList.remove("active");
      document.getElementById("importModeHint").textContent = "Adds new entries and categories without deleting what you already have.";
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

    // Handle PWA shortcut query params (?new=expense or ?new=income)
    const params = new URLSearchParams(location.search);
    const quickNew = params.get("new");
    if (quickNew === "expense" || quickNew === "income") {
      history.replaceState({}, "", location.pathname);
      openAddModal(quickNew);
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();

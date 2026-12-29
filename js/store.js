/* My Expenses — Offline-first local data store, INR formatting & analytics engine */
(function () {
  const STORAGE_KEY = "myexpenses.data.v1";

  const DEFAULT_CATEGORIES = [
    // Expense categories
    { id: "food", name: "Food & Dining", type: "expense", icon: "utensils", color: "#F43F5E", isDefault: true },
    { id: "groceries", name: "Groceries", type: "expense", icon: "basket", color: "#FB923C", isDefault: true },
    { id: "travel", name: "Travel & Fuel", type: "expense", icon: "car", color: "#38BDF8", isDefault: true },
    { id: "shopping", name: "Shopping", type: "expense", icon: "bag", color: "#A78BFA", isDefault: true },
    { id: "bills", name: "Bills & Recharge", type: "expense", icon: "bolt", color: "#FBBF24", isDefault: true },
    { id: "rent", name: "Rent & Housing", type: "expense", icon: "building", color: "#818CF8", isDefault: true },
    { id: "health", name: "Health", type: "expense", icon: "heart", color: "#EC4899", isDefault: true },
    { id: "entertainment", name: "Entertainment", type: "expense", icon: "film", color: "#2DD4BF", isDefault: true },
    { id: "education", name: "Education", type: "expense", icon: "book", color: "#60A5FA", isDefault: true },
    { id: "other_exp", name: "Other", type: "expense", icon: "box", color: "#94A3B8", isDefault: true },
    // Income categories
    { id: "salary", name: "Salary", type: "income", icon: "briefcase", color: "#10B981", isDefault: true },
    { id: "freelance", name: "Freelance", type: "income", icon: "trending", color: "#14B8A6", isDefault: true },
    { id: "gift", name: "Gift / Bonus", type: "income", icon: "gift", color: "#34D399", isDefault: true },
    { id: "refund", name: "Refund / Cashback", type: "income", icon: "coins", color: "#22D3EE", isDefault: true },
    { id: "other_inc", name: "Other Income", type: "income", icon: "box", color: "#6EE7B7", isDefault: true },
  ];

  const CATEGORY_COLORS = [
    "#F43F5E", "#FB923C", "#FBBF24", "#10B981", "#14B8A6",
    "#22D3EE", "#38BDF8", "#60A5FA", "#818CF8", "#A78BFA",
    "#EC4899", "#94A3B8",
  ];

  function emptyState() {
    return {
      version: 1,
      transactions: [],
      categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
      budget: {
        monthlyLimit: 0, // 0 means unset
        overrides: {}, // { "YYYY-MM": number }
      },
      settings: {
        showDecimals: false,
      },
    };
  }

  function genId(prefix = "tx") {
    if (window.crypto && crypto.randomUUID) {
      return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
    }
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function normalizeState(raw) {
    const base = emptyState();
    if (!raw || typeof raw !== "object") return base;

    const cats = Array.isArray(raw.categories) && raw.categories.length > 0
      ? raw.categories
          .filter((c) => c && typeof c.id === "string" && typeof c.name === "string" && (c.type === "expense" || c.type === "income"))
          .map((c) => ({
            id: c.id.trim().slice(0, 40),
            name: c.name.trim().slice(0, 32),
            type: c.type,
            icon: typeof c.icon === "string" ? c.icon : "tag",
            color: /^#[0-9a-fA-F]{6}$/.test(c.color || "") ? c.color : "#94A3B8",
            isDefault: Boolean(c.isDefault),
          }))
      : base.categories;

    // Guarantee fallback categories always exist
    if (!cats.some((c) => c.id === "other_exp")) {
      cats.push({ ...DEFAULT_CATEGORIES.find((c) => c.id === "other_exp") });
    }
    if (!cats.some((c) => c.id === "other_inc")) {
      cats.push({ ...DEFAULT_CATEGORIES.find((c) => c.id === "other_inc") });
    }

    const catIds = new Set(cats.map((c) => c.id));
    const txs = Array.isArray(raw.transactions)
      ? raw.transactions
          .filter((t) => t && (t.type === "expense" || t.type === "income") && Number(t.amount) > 0 && /^\d{4}-\d{2}-\d{2}$/.test(t.date || ""))
          .map((t) => ({
            id: typeof t.id === "string" && t.id ? t.id : genId("tx"),
            type: t.type,
            amount: Math.round(Number(t.amount) * 100) / 100,
            title: String(t.title || "").trim().slice(0, 80),
            categoryId: catIds.has(t.categoryId) ? t.categoryId : t.type === "income" ? "other_inc" : "other_exp",
            date: t.date,
            note: String(t.note || "").trim().slice(0, 240),
            tags: Array.isArray(t.tags)
              ? [...new Set(t.tags.map((g) => String(g).trim().toLowerCase().replace(/^#+/, "")).filter(Boolean))].slice(0, 6)
              : [],
            createdAt: typeof t.createdAt === "number" ? t.createdAt : Date.now(),
            updatedAt: typeof t.updatedAt === "number" ? t.updatedAt : Date.now(),
          }))
      : [];

    const overrides = {};
    if (raw.budget && raw.budget.overrides && typeof raw.budget.overrides === "object") {
      Object.entries(raw.budget.overrides).forEach(([k, v]) => {
        if (/^\d{4}-\d{2}$/.test(k) && Number.isFinite(Number(v)) && Number(v) >= 0) {
          overrides[k] = Math.round(Number(v) * 100) / 100;
        }
      });
    }

    return {
      version: 1,
      transactions: txs,
      categories: cats,
      budget: {
        monthlyLimit: raw.budget && Number.isFinite(Number(raw.budget.monthlyLimit)) && Number(raw.budget.monthlyLimit) >= 0
          ? Math.round(Number(raw.budget.monthlyLimit) * 100) / 100
          : 0,
        overrides,
      },
      settings: {
        showDecimals: Boolean(raw.settings && raw.settings.showDecimals),
      },
    };
  }

  function load() {
    try {
      const str = localStorage.getItem(STORAGE_KEY);
      if (!str) return emptyState();
      return normalizeState(JSON.parse(str));
    } catch (_) {
      return emptyState();
    }
  }

  let state = load();

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.error("Failed to save data:", e);
    }
  }

  // ---- Local-timezone safe date helpers ----
  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function currentMonthKey() {
    return todayISO().slice(0, 7);
  }

  function shiftMonth(ym, delta) {
    const [y, m] = ym.split("-").map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
  }

  function daysInMonth(ym) {
    const [y, m] = ym.split("-").map(Number);
    return new Date(y, m, 0).getDate();
  }

  function formatMonthLabel(ym, short = false) {
    const [y, m] = ym.split("-").map(Number);
    const d = new Date(y, m - 1, 1);
    return d.toLocaleDateString("en-IN", { month: short ? "short" : "long", year: "numeric" });
  }

  function formatDateLabel(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
    const today = todayISO();
    const yesterday = (() => {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    })();
    if (iso === today) return "Today";
    if (iso === yesterday) return "Yesterday";
    const [y, m, day] = iso.split("-").map(Number);
    const d = new Date(y, m - 1, day);
    const opts = y === new Date().getFullYear()
      ? { weekday: "short", day: "numeric", month: "short" }
      : { day: "numeric", month: "short", year: "numeric" };
    return d.toLocaleDateString("en-IN", opts);
  }

  function isWeekend(iso) {
    const [y, m, day] = iso.split("-").map(Number);
    const wd = new Date(y, m - 1, day).getDay();
    return wd === 0 || wd === 6;
  }

  // ---- Indian Rupee formatting ----
  function formatINR(value, opts = {}) {
    const num = Number(value) || 0;
    const abs = Math.abs(num);
    const hasPaise = Math.abs(abs - Math.round(abs)) >= 0.005;
    const useDecimals = opts.decimals !== undefined ? opts.decimals : (state.settings.showDecimals || hasPaise);
    const formatted = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: useDecimals ? 2 : 0,
      maximumFractionDigits: useDecimals ? 2 : 0,
    }).format(abs);
    if (num < 0) return `-${formatted}`;
    if (opts.signed && num > 0) return `+${formatted}`;
    return formatted;
  }

  function formatCompactINR(value) {
    const abs = Math.abs(Number(value) || 0);
    const sign = value < 0 ? "-" : "";
    if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(1).replace(/\.0$/, "")}Cr`;
    if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(1).replace(/\.0$/, "")}L`;
    if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(1).replace(/\.0$/, "")}k`;
    return `${sign}₹${Math.round(abs)}`;
  }

  // ---- Budget & Safe-to-Spend math ----
  function getMonthBudget(ym) {
    if (Object.prototype.hasOwnProperty.call(state.budget.overrides, ym)) {
      return state.budget.overrides[ym];
    }
    return state.budget.monthlyLimit || 0;
  }

  function getMonthSummary(ym) {
    const txs = state.transactions.filter((t) => t.date.startsWith(ym));
    const totalExpense = txs.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
    const totalIncome = txs.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const net = totalIncome - totalExpense;
    const budget = getMonthBudget(ym);
    const hasBudget = budget > 0;
    const remaining = hasBudget ? budget - totalExpense : 0;
    const pct = hasBudget ? (totalExpense / budget) * 100 : 0;

    const totalDays = daysInMonth(ym);
    const curYM = currentMonthKey();
    const todayDay = Number(todayISO().slice(8, 10));

    let monthStatus = "current"; // past | current | future
    let daysElapsed = totalDays;
    let daysLeft = 0;

    if (ym < curYM) {
      monthStatus = "past";
      daysElapsed = totalDays;
      daysLeft = 0;
    } else if (ym > curYM) {
      monthStatus = "future";
      daysElapsed = 0;
      daysLeft = totalDays;
    } else {
      monthStatus = "current";
      daysElapsed = Math.max(1, todayDay);
      daysLeft = totalDays - todayDay + 1; // includes today
    }

    const dailySafe = hasBudget && daysLeft > 0 ? remaining / daysLeft : null;
    const avgDailySpend = daysElapsed > 0 ? totalExpense / daysElapsed : 0;
    const projectedSpend = monthStatus === "current" ? avgDailySpend * totalDays : totalExpense;
    const timeElapsedPct = totalDays > 0 ? (daysElapsed / totalDays) * 100 : 0;

    const allIncome = state.transactions.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const allExpense = state.transactions.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);

    return {
      ym,
      txs,
      totalExpense: Math.round(totalExpense * 100) / 100,
      totalIncome: Math.round(totalIncome * 100) / 100,
      net: Math.round(net * 100) / 100,
      allTimeBalance: Math.round((allIncome - allExpense) * 100) / 100,
      budget,
      hasBudget,
      remaining: Math.round(remaining * 100) / 100,
      pct,
      totalDays,
      daysElapsed,
      daysLeft,
      monthStatus,
      dailySafe: dailySafe !== null ? Math.round(dailySafe * 100) / 100 : null,
      avgDailySpend: Math.round(avgDailySpend * 100) / 100,
      projectedSpend: Math.round(projectedSpend * 100) / 100,
      timeElapsedPct,
      isCustomOverride: Object.prototype.hasOwnProperty.call(state.budget.overrides, ym),
    };
  }

  function getCategoryMap() {
    const map = {};
    state.categories.forEach((c) => { map[c.id] = c; });
    return map;
  }

  function getCategoryBreakdown(ym, type = "expense") {
    const map = getCategoryMap();
    const totals = {};
    let grand = 0;

    state.transactions.forEach((t) => {
      if (ym && !t.date.startsWith(ym)) return;
      if (t.type !== type) return;
      grand += t.amount;
      if (!totals[t.categoryId]) {
        totals[t.categoryId] = { categoryId: t.categoryId, amount: 0, count: 0 };
      }
      totals[t.categoryId].amount += t.amount;
      totals[t.categoryId].count += 1;
    });

    return Object.values(totals)
      .map((row) => {
        const cat = map[row.categoryId] || {
          id: row.categoryId,
          name: "Other",
          icon: "box",
          color: "#94A3B8",
        };
        return {
          ...row,
          amount: Math.round(row.amount * 100) / 100,
          avg: row.count > 0 ? Math.round((row.amount / row.count) * 100) / 100 : 0,
          share: grand > 0 ? (row.amount / grand) * 100 : 0,
          name: cat.name,
          icon: cat.icon,
          color: cat.color,
        };
      })
      .sort((a, b) => b.amount - a.amount);
  }

  function getDailyExpenseSeries(ym) {
    const totalDays = daysInMonth(ym);
    const values = Array(totalDays).fill(0);
    state.transactions.forEach((t) => {
      if (t.type !== "expense" || !t.date.startsWith(ym)) return;
      const day = Number(t.date.slice(8, 10));
      if (day >= 1 && day <= totalDays) values[day - 1] += t.amount;
    });
    return values.map((v, idx) => ({
      day: idx + 1,
      date: `${ym}-${pad2(idx + 1)}`,
      amount: Math.round(v * 100) / 100,
    }));
  }

  function getSixMonthSeries(endYM) {
    const result = [];
    for (let i = 5; i >= 0; i--) {
      const ym = shiftMonth(endYM, -i);
      const txs = state.transactions.filter((t) => t.date.startsWith(ym));
      const expense = txs.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
      const income = txs.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
      const [y, m] = ym.split("-").map(Number);
      const label = new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "short" });
      result.push({
        ym,
        label,
        expense: Math.round(expense * 100) / 100,
        income: Math.round(income * 100) / 100,
      });
    }
    return result;
  }

  function getInsights(ym) {
    const summary = getMonthSummary(ym);
    const breakdown = getCategoryBreakdown(ym, "expense");
    const expenses = summary.txs.filter((t) => t.type === "expense");
    const prevSummary = getMonthSummary(shiftMonth(ym, -1));

    const biggest = expenses.length > 0
      ? expenses.reduce((best, t) => (t.amount > best.amount ? t : best), expenses[0])
      : null;

    let weekendSum = 0, weekdaySum = 0;
    const weekendDays = new Set(), weekdayDays = new Set();
    expenses.forEach((t) => {
      if (isWeekend(t.date)) {
        weekendSum += t.amount;
        weekendDays.add(t.date);
      } else {
        weekdaySum += t.amount;
        weekdayDays.add(t.date);
      }
    });

    const momDelta = prevSummary.totalExpense > 0
      ? ((summary.totalExpense - prevSummary.totalExpense) / prevSummary.totalExpense) * 100
      : null;

    const savingsRate = summary.totalIncome > 0
      ? ((summary.totalIncome - summary.totalExpense) / summary.totalIncome) * 100
      : null;

    return {
      summary,
      topCategory: breakdown[0] || null,
      biggest,
      breakdown,
      weekendTotal: Math.round(weekendSum * 100) / 100,
      weekdayTotal: Math.round(weekdaySum * 100) / 100,
      weekendAvg: weekendDays.size > 0 ? Math.round((weekendSum / weekendDays.size) * 100) / 100 : 0,
      weekdayAvg: weekdayDays.size > 0 ? Math.round((weekdaySum / weekdayDays.size) * 100) / 100 : 0,
      momDelta,
      prevExpense: prevSummary.totalExpense,
      savingsRate,
      expenseCount: expenses.length,
    };
  }

  function getAllTags() {
    const set = new Set();
    state.transactions.forEach((t) => {
      (t.tags || []).forEach((g) => set.add(g));
    });
    return [...set].sort();
  }

  // ---- CSV export helper ----
  function csvSafe(val) {
    let s = String(val ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
    return s;
  }

  function buildCSV(scope = "all", ym = null) {
    const map = getCategoryMap();
    const list = scope === "month" && ym
      ? state.transactions.filter((t) => t.date.startsWith(ym))
      : [...state.transactions];
    list.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

    const header = ["Date", "Type", "Title", "Category", "Amount (INR)", "Tags", "Note"];
    const rows = [header.map(csvSafe).join(",")];
    list.forEach((t) => {
      const cat = map[t.categoryId];
      rows.push([
        t.date,
        t.type,
        t.title || (cat ? cat.name : ""),
        cat ? cat.name : t.categoryId,
        t.amount.toFixed(2),
        (t.tags || []).join(" "),
        t.note || "",
      ].map(csvSafe).join(","));
    });
    // BOM ensures Excel & Sheets display ₹ / UTF-8 cleanly
    return "\uFEFF" + rows.join("\r\n");
  }

  // ---- Mutations ----
  const api = {
    COLORS: CATEGORY_COLORS,
    getState: () => state,
    todayISO,
    currentMonthKey,
    shiftMonth,
    daysInMonth,
    formatMonthLabel,
    formatDateLabel,
    formatINR,
    formatCompactINR,
    getMonthBudget,
    getMonthSummary,
    getCategoryMap,
    getCategories: (type) => (type ? state.categories.filter((c) => c.type === type) : [...state.categories]),
    getCategoryBreakdown,
    getDailyExpenseSeries,
    getSixMonthSeries,
    getInsights,
    getAllTags,
    buildCSV,

    addTransaction(data) {
      const now = Date.now();
      const tx = {
        id: genId("tx"),
        type: data.type === "income" ? "income" : "expense",
        amount: Math.round(Number(data.amount) * 100) / 100,
        title: String(data.title || "").trim().slice(0, 80),
        categoryId: data.categoryId,
        date: data.date,
        note: String(data.note || "").trim().slice(0, 240),
        tags: [...new Set((data.tags || []).map((g) => String(g).trim().toLowerCase().replace(/^#+/, "")).filter(Boolean))].slice(0, 6),
        createdAt: now,
        updatedAt: now,
      };
      state.transactions.push(tx);
      save();
      return tx;
    },

    restoreTransaction(tx) {
      if (!tx || !tx.id) return;
      if (!state.transactions.some((x) => x.id === tx.id)) {
        state.transactions.push(tx);
        save();
      }
    },

    updateTransaction(id, patch) {
      const idx = state.transactions.findIndex((t) => t.id === id);
      if (idx === -1) return null;
      const cur = state.transactions[idx];
      const next = {
        ...cur,
        type: patch.type === "income" ? "income" : "expense",
        amount: Math.round(Number(patch.amount) * 100) / 100,
        title: String(patch.title || "").trim().slice(0, 80),
        categoryId: patch.categoryId || cur.categoryId,
        date: patch.date || cur.date,
        note: String(patch.note || "").trim().slice(0, 240),
        tags: [...new Set((patch.tags || []).map((g) => String(g).trim().toLowerCase().replace(/^#+/, "")).filter(Boolean))].slice(0, 6),
        updatedAt: Date.now(),
      };
      state.transactions[idx] = next;
      save();
      return next;
    },

    deleteTransaction(id) {
      const idx = state.transactions.findIndex((t) => t.id === id);
      if (idx === -1) return null;
      const [removed] = state.transactions.splice(idx, 1);
      save();
      return removed;
    },

    setDefaultBudget(amount) {
      state.budget.monthlyLimit = Math.max(0, Math.round((Number(amount) || 0) * 100) / 100);
      save();
    },

    setMonthBudgetOverride(ym, amount) {
      if (amount === null || amount === "") {
        delete state.budget.overrides[ym];
      } else {
        state.budget.overrides[ym] = Math.max(0, Math.round((Number(amount) || 0) * 100) / 100);
      }
      save();
    },

    addCategory({ name, type, icon, color }) {
      const cleanName = String(name || "").trim().slice(0, 32);
      if (!cleanName) return { error: "Please enter a category name." };
      const cleanType = type === "income" ? "income" : "expense";
      if (state.categories.some((c) => c.type === cleanType && c.name.toLowerCase() === cleanName.toLowerCase())) {
        return { error: "That category already exists." };
      }
      const cat = {
        id: genId("cat"),
        name: cleanName,
        type: cleanType,
        icon: icon || "tag",
        color: /^#[0-9a-fA-F]{6}$/.test(color || "") ? color : CATEGORY_COLORS[0],
        isDefault: false,
      };
      state.categories.push(cat);
      save();
      return { category: cat };
    },

    deleteCategory(id) {
      const cat = state.categories.find((c) => c.id === id);
      if (!cat) return { error: "Category not found." };
      if (cat.id === "other_exp" || cat.id === "other_inc") {
        return { error: "Fallback category cannot be deleted." };
      }
      const fallback = cat.type === "income" ? "other_inc" : "other_exp";
      let reassigned = 0;
      state.transactions.forEach((t) => {
        if (t.categoryId === id) {
          t.categoryId = fallback;
          reassigned += 1;
        }
      });
      state.categories = state.categories.filter((c) => c.id !== id);
      save();
      return { reassigned };
    },

    setShowDecimals(val) {
      state.settings.showDecimals = Boolean(val);
      save();
    },

    exportJSON() {
      return JSON.stringify(
        {
          app: "My Expenses",
          exportedAt: new Date().toISOString(),
          data: state,
        },
        null,
        2
      );
    },

    parseBackup(jsonText) {
      let parsed;
      try {
        parsed = JSON.parse(jsonText);
      } catch (_) {
        return { error: "That file isn't valid JSON." };
      }
      const payload = parsed && parsed.data ? parsed.data : parsed;
      if (!payload || typeof payload !== "object" || !Array.isArray(payload.transactions)) {
        return { error: "Backup format not recognized. Expected a My Expenses JSON export." };
      }
      const normalized = normalizeState(payload);
      return { normalized };
    },

    importData(normalized, mode = "merge") {
      if (mode === "replace") {
        state = normalized;
      } else {
        // Merge categories by id
        const existingCatIds = new Set(state.categories.map((c) => c.id));
        normalized.categories.forEach((c) => {
          if (!existingCatIds.has(c.id)) {
            state.categories.push(c);
            existingCatIds.add(c.id);
          }
        });
        // Merge transactions by id
        const existingTxIds = new Set(state.transactions.map((t) => t.id));
        normalized.transactions.forEach((t) => {
          if (!existingTxIds.has(t.id)) {
            state.transactions.push(t);
            existingTxIds.add(t.id);
          }
        });
        if (state.budget.monthlyLimit === 0 && normalized.budget.monthlyLimit > 0) {
          state.budget.monthlyLimit = normalized.budget.monthlyLimit;
        }
        state.budget.overrides = { ...normalized.budget.overrides, ...state.budget.overrides };
      }
      save();
      return state;
    },

    clearAll() {
      state = emptyState();
      save();
    },
  };

  window.ExpenseStore = api;
})();

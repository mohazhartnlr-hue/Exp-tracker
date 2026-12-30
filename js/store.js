/* My Expenses — Offline-first local data store, INR formatting & analytics engine (v2) */
(function () {
  const STORAGE_KEY = "myexpenses.data.v1";

  const PAYMENT_METHODS = [
    { id: "upi", name: "UPI", short: "UPI", icon: "upi", color: "#10B981" },
    { id: "cash", name: "Cash", short: "Cash", icon: "cash", color: "#F59E0B" },
    { id: "debit_card", name: "Debit Card", short: "Debit", icon: "card", color: "#38BDF8" },
    { id: "credit_card", name: "Credit Card", short: "Credit", icon: "card", color: "#A78BFA" },
    { id: "bank", name: "Bank Transfer", short: "Bank", icon: "bank", color: "#60A5FA" },
  ];

  const ACCOUNT_TYPES = [
    { id: "bank", name: "Bank Account", icon: "bank" },
    { id: "cash", name: "Cash Wallet", icon: "cash" },
    { id: "credit_card", name: "Credit Card", icon: "card" },
    { id: "wallet", name: "UPI / Wallet", icon: "upi" },
  ];

  const DEFAULT_ACCOUNTS = [
    { id: "acc_bank", name: "Primary Bank", type: "bank", openingBalance: 0, color: "#10B981", isDefault: true },
    { id: "acc_cash", name: "Cash Wallet", type: "cash", openingBalance: 0, color: "#F59E0B", isDefault: true },
  ];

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

  const VALID_METHOD_IDS = new Set(PAYMENT_METHODS.map((m) => m.id));
  const VALID_ACC_TYPES = new Set(ACCOUNT_TYPES.map((a) => a.id));

  function emptyState() {
    return {
      version: 2,
      transactions: [],
      categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
      accounts: DEFAULT_ACCOUNTS.map((a) => ({ ...a })),
      udhar: [],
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

    if (!cats.some((c) => c.id === "other_exp")) {
      cats.push({ ...DEFAULT_CATEGORIES.find((c) => c.id === "other_exp") });
    }
    if (!cats.some((c) => c.id === "other_inc")) {
      cats.push({ ...DEFAULT_CATEGORIES.find((c) => c.id === "other_inc") });
    }

    const accounts = Array.isArray(raw.accounts) && raw.accounts.length > 0
      ? raw.accounts
          .filter((a) => a && typeof a.id === "string" && typeof a.name === "string" && a.name.trim())
          .map((a) => ({
            id: a.id.trim().slice(0, 40),
            name: a.name.trim().slice(0, 32),
            type: VALID_ACC_TYPES.has(a.type) ? a.type : "bank",
            openingBalance: Number.isFinite(Number(a.openingBalance))
              ? Math.round(Number(a.openingBalance) * 100) / 100
              : 0,
            color: /^#[0-9a-fA-F]{6}$/.test(a.color || "") ? a.color : "#10B981",
            isDefault: Boolean(a.isDefault),
          }))
      : base.accounts;

    if (accounts.length === 0) {
      accounts.push({ ...DEFAULT_ACCOUNTS[0] });
    }

    const accIds = new Set(accounts.map((a) => a.id));
    const defaultAccId = accounts[0].id;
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
            paymentMethod: VALID_METHOD_IDS.has(t.paymentMethod) ? t.paymentMethod : "upi",
            accountId: accIds.has(t.accountId) ? t.accountId : defaultAccId,
            date: t.date,
            note: String(t.note || "").trim().slice(0, 240),
            tags: Array.isArray(t.tags)
              ? [...new Set(t.tags.map((g) => String(g).trim().toLowerCase().replace(/^#+/, "")).filter(Boolean))].slice(0, 6)
              : [],
            createdAt: typeof t.createdAt === "number" ? t.createdAt : Date.now(),
            updatedAt: typeof t.updatedAt === "number" ? t.updatedAt : Date.now(),
          }))
      : [];

    const udhar = Array.isArray(raw.udhar)
      ? raw.udhar
          .filter((u) => u && (u.kind === "lent" || u.kind === "borrowed") && String(u.person || "").trim() && Number(u.amount) > 0 && /^\d{4}-\d{2}-\d{2}$/.test(u.date || ""))
          .map((u) => {
            const amount = Math.round(Number(u.amount) * 100) / 100;
            const settled = Math.min(amount, Math.max(0, Math.round((Number(u.settledAmount) || 0) * 100) / 100));
            return {
              id: typeof u.id === "string" && u.id ? u.id : genId("ud"),
              kind: u.kind,
              person: String(u.person).trim().slice(0, 60),
              amount,
              settledAmount: settled,
              date: u.date,
              dueDate: /^\d{4}-\d{2}-\d{2}$/.test(u.dueDate || "") ? u.dueDate : "",
              paymentMethod: VALID_METHOD_IDS.has(u.paymentMethod) ? u.paymentMethod : "upi",
              accountId: accIds.has(u.accountId) ? u.accountId : defaultAccId,
              note: String(u.note || "").trim().slice(0, 240),
              createdAt: typeof u.createdAt === "number" ? u.createdAt : Date.now(),
              updatedAt: typeof u.updatedAt === "number" ? u.updatedAt : Date.now(),
            };
          })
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
      version: 2,
      transactions: txs,
      categories: cats,
      accounts,
      udhar,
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

  function matchAccount(tx, accountId) {
    return !accountId || accountId === "all" || tx.accountId === accountId;
  }

  function getMethodMap() {
    const map = {};
    PAYMENT_METHODS.forEach((m) => { map[m.id] = m; });
    return map;
  }

  function getAccountMap() {
    const map = {};
    state.accounts.forEach((a) => { map[a.id] = a; });
    return map;
  }

  function getAccountBalances() {
    const totals = {};
    state.accounts.forEach((a) => {
      totals[a.id] = {
        ...a,
        income: 0,
        expense: 0,
        txCount: 0,
        balance: a.openingBalance || 0,
      };
    });

    state.transactions.forEach((t) => {
      const bucket = totals[t.accountId];
      if (!bucket) return;
      bucket.txCount += 1;
      if (t.type === "income") {
        bucket.income += t.amount;
        bucket.balance += t.amount;
      } else {
        bucket.expense += t.amount;
        bucket.balance -= t.amount;
      }
    });

    return Object.values(totals).map((a) => ({
      ...a,
      income: Math.round(a.income * 100) / 100,
      expense: Math.round(a.expense * 100) / 100,
      balance: Math.round(a.balance * 100) / 100,
    }));
  }

  // ---- Budget & Safe-to-Spend math ----
  function getMonthBudget(ym) {
    if (Object.prototype.hasOwnProperty.call(state.budget.overrides, ym)) {
      return state.budget.overrides[ym];
    }
    return state.budget.monthlyLimit || 0;
  }

  function getMonthSummary(ym, accountId = "all") {
    const scopedAll = state.transactions.filter((t) => matchAccount(t, accountId));
    const txs = scopedAll.filter((t) => t.date.startsWith(ym));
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

    let monthStatus = "current";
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
      daysLeft = totalDays - todayDay + 1;
    }

    const dailySafe = hasBudget && daysLeft > 0 ? remaining / daysLeft : null;
    const avgDailySpend = daysElapsed > 0 ? totalExpense / daysElapsed : 0;
    const projectedSpend = monthStatus === "current" ? avgDailySpend * totalDays : totalExpense;
    const timeElapsedPct = totalDays > 0 ? (daysElapsed / totalDays) * 100 : 0;

    const openingSum = state.accounts
      .filter((a) => !accountId || accountId === "all" || a.id === accountId)
      .reduce((s, a) => s + (a.openingBalance || 0), 0);

    const allIncome = scopedAll.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const allExpense = scopedAll.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);

    return {
      ym,
      accountId,
      txs,
      totalExpense: Math.round(totalExpense * 100) / 100,
      totalIncome: Math.round(totalIncome * 100) / 100,
      net: Math.round(net * 100) / 100,
      allTimeBalance: Math.round((openingSum + allIncome - allExpense) * 100) / 100,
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

  function getCategoryBreakdown(ym, type = "expense", accountId = "all") {
    const map = getCategoryMap();
    const totals = {};
    let grand = 0;

    state.transactions.forEach((t) => {
      if (!matchAccount(t, accountId)) return;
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

  function getPaymentBreakdown(ym, type = "expense", accountId = "all") {
    const map = getMethodMap();
    const totals = {};
    let grand = 0;

    state.transactions.forEach((t) => {
      if (!matchAccount(t, accountId)) return;
      if (ym && !t.date.startsWith(ym)) return;
      if (t.type !== type) return;
      const mid = VALID_METHOD_IDS.has(t.paymentMethod) ? t.paymentMethod : "upi";
      grand += t.amount;
      if (!totals[mid]) {
        totals[mid] = { methodId: mid, amount: 0, count: 0 };
      }
      totals[mid].amount += t.amount;
      totals[mid].count += 1;
    });

    return Object.values(totals)
      .map((row) => {
        const m = map[row.methodId] || PAYMENT_METHODS[0];
        return {
          ...row,
          amount: Math.round(row.amount * 100) / 100,
          share: grand > 0 ? (row.amount / grand) * 100 : 0,
          name: m.name,
          short: m.short,
          icon: m.icon,
          color: m.color,
        };
      })
      .sort((a, b) => b.amount - a.amount);
  }

  function getDailyExpenseSeries(ym, accountId = "all") {
    const totalDays = daysInMonth(ym);
    const values = Array(totalDays).fill(0);
    state.transactions.forEach((t) => {
      if (!matchAccount(t, accountId)) return;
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

  function getSixMonthSeries(endYM, accountId = "all") {
    const result = [];
    for (let i = 5; i >= 0; i--) {
      const ym = shiftMonth(endYM, -i);
      const txs = state.transactions.filter((t) => matchAccount(t, accountId) && t.date.startsWith(ym));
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

  function getInsights(ym, accountId = "all") {
    const summary = getMonthSummary(ym, accountId);
    const breakdown = getCategoryBreakdown(ym, "expense", accountId);
    const paymentBreakdown = getPaymentBreakdown(ym, "expense", accountId);
    const expenses = summary.txs.filter((t) => t.type === "expense");
    const prevSummary = getMonthSummary(shiftMonth(ym, -1), accountId);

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
      topPayment: paymentBreakdown[0] || null,
      biggest,
      breakdown,
      paymentBreakdown,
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

  function getUdharSummary() {
    let toReceive = 0;
    let toPay = 0;
    let pendingCount = 0;
    let settledCount = 0;

    state.udhar.forEach((u) => {
      const due = Math.max(0, Math.round((u.amount - (u.settledAmount || 0)) * 100) / 100);
      if (due <= 0.005) {
        settledCount += 1;
      } else {
        pendingCount += 1;
        if (u.kind === "lent") toReceive += due;
        else toPay += due;
      }
    });

    return {
      toReceive: Math.round(toReceive * 100) / 100,
      toPay: Math.round(toPay * 100) / 100,
      net: Math.round((toReceive - toPay) * 100) / 100,
      pendingCount,
      settledCount,
      totalCount: state.udhar.length,
    };
  }

  function getAllTags() {
    const set = new Set();
    state.transactions.forEach((t) => {
      (t.tags || []).forEach((g) => set.add(g));
    });
    return [...set].sort();
  }

  // ---- CSV export helpers ----
  function csvSafe(val) {
    let s = String(val ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
    return s;
  }

  function buildCSV(scope = "all", ym = null, accountId = "all") {
    const catMap = getCategoryMap();
    const accMap = getAccountMap();
    const methMap = getMethodMap();
    const list = state.transactions.filter((t) => {
      if (!matchAccount(t, accountId)) return false;
      if (scope === "month" && ym && !t.date.startsWith(ym)) return false;
      return true;
    });
    list.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

    const header = ["Date", "Type", "Title", "Category", "Account", "Payment Method", "Amount (INR)", "Tags", "Note"];
    const rows = [header.map(csvSafe).join(",")];
    list.forEach((t) => {
      const cat = catMap[t.categoryId];
      const acc = accMap[t.accountId];
      const meth = methMap[t.paymentMethod];
      rows.push([
        t.date,
        t.type,
        t.title || (cat ? cat.name : ""),
        cat ? cat.name : t.categoryId,
        acc ? acc.name : "",
        meth ? meth.name : "",
        t.amount.toFixed(2),
        (t.tags || []).join(" "),
        t.note || "",
      ].map(csvSafe).join(","));
    });
    return "\uFEFF" + rows.join("\r\n");
  }

  function buildUdharCSV() {
    const accMap = getAccountMap();
    const methMap = getMethodMap();
    const list = [...state.udhar].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    const header = ["Date", "Due Date", "Type", "Person", "Amount (INR)", "Settled (INR)", "Pending (INR)", "Status", "Account", "Payment Method", "Note"];
    const rows = [header.map(csvSafe).join(",")];
    list.forEach((u) => {
      const pending = Math.max(0, u.amount - (u.settledAmount || 0));
      const status = pending <= 0.005 ? "Settled" : (u.settledAmount > 0 ? "Partial" : "Pending");
      rows.push([
        u.date,
        u.dueDate || "",
        u.kind === "lent" ? "Lent (To Receive)" : "Borrowed (To Pay)",
        u.person,
        u.amount.toFixed(2),
        (u.settledAmount || 0).toFixed(2),
        pending.toFixed(2),
        status,
        accMap[u.accountId]?.name || "",
        methMap[u.paymentMethod]?.name || "",
        u.note || "",
      ].map(csvSafe).join(","));
    });
    return "\uFEFF" + rows.join("\r\n");
  }

  // ---- API & Mutations ----
  const api = {
    COLORS: CATEGORY_COLORS,
    PAYMENT_METHODS,
    ACCOUNT_TYPES,
    getState: () => state,
    todayISO,
    currentMonthKey,
    shiftMonth,
    daysInMonth,
    formatMonthLabel,
    formatDateLabel,
    formatINR,
    formatCompactINR,
    getMethodMap,
    getAccounts: () => [...state.accounts],
    getAccountMap,
    getAccountBalances,
    getMonthBudget,
    getMonthSummary,
    getCategoryMap,
    getCategories: (type) => (type ? state.categories.filter((c) => c.type === type) : [...state.categories]),
    getCategoryBreakdown,
    getPaymentBreakdown,
    getDailyExpenseSeries,
    getSixMonthSeries,
    getInsights,
    getUdharSummary,
    getUdharList: () => [...state.udhar],
    getAllTags,
    buildCSV,
    buildUdharCSV,

    // Transactions
    addTransaction(data) {
      const now = Date.now();
      const defaultAccId = state.accounts[0] ? state.accounts[0].id : "acc_bank";
      const tx = {
        id: genId("tx"),
        type: data.type === "income" ? "income" : "expense",
        amount: Math.round(Number(data.amount) * 100) / 100,
        title: String(data.title || "").trim().slice(0, 80),
        categoryId: data.categoryId,
        paymentMethod: VALID_METHOD_IDS.has(data.paymentMethod) ? data.paymentMethod : "upi",
        accountId: state.accounts.some((a) => a.id === data.accountId) ? data.accountId : defaultAccId,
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
        paymentMethod: VALID_METHOD_IDS.has(patch.paymentMethod) ? patch.paymentMethod : (cur.paymentMethod || "upi"),
        accountId: state.accounts.some((a) => a.id === patch.accountId) ? patch.accountId : cur.accountId,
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

    // Accounts (multiple banks/wallets)
    addAccount({ name, type, openingBalance, color }) {
      const cleanName = String(name || "").trim().slice(0, 32);
      if (!cleanName) return { error: "Please enter an account name." };
      if (state.accounts.some((a) => a.name.toLowerCase() === cleanName.toLowerCase())) {
        return { error: "An account with that name already exists." };
      }
      const acc = {
        id: genId("acc"),
        name: cleanName,
        type: VALID_ACC_TYPES.has(type) ? type : "bank",
        openingBalance: Number.isFinite(Number(openingBalance))
          ? Math.round(Number(openingBalance) * 100) / 100
          : 0,
        color: /^#[0-9a-fA-F]{6}$/.test(color || "") ? color : "#10B981",
        isDefault: false,
      };
      state.accounts.push(acc);
      save();
      return { account: acc };
    },

    updateAccount(id, patch) {
      const idx = state.accounts.findIndex((a) => a.id === id);
      if (idx === -1) return { error: "Account not found." };
      const cur = state.accounts[idx];
      const nextName = String(patch.name ?? cur.name).trim().slice(0, 32);
      if (!nextName) return { error: "Account name cannot be empty." };
      state.accounts[idx] = {
        ...cur,
        name: nextName,
        type: VALID_ACC_TYPES.has(patch.type) ? patch.type : cur.type,
        openingBalance: Number.isFinite(Number(patch.openingBalance))
          ? Math.round(Number(patch.openingBalance) * 100) / 100
          : cur.openingBalance,
        color: /^#[0-9a-fA-F]{6}$/.test(patch.color || "") ? patch.color : cur.color,
      };
      save();
      return { account: state.accounts[idx] };
    },

    deleteAccount(id) {
      if (state.accounts.length <= 1) {
        return { error: "You must keep at least one account." };
      }
      const idx = state.accounts.findIndex((a) => a.id === id);
      if (idx === -1) return { error: "Account not found." };
      const fallback = state.accounts.find((a) => a.id !== id).id;
      let reassigned = 0;
      state.transactions.forEach((t) => {
        if (t.accountId === id) {
          t.accountId = fallback;
          reassigned += 1;
        }
      });
      state.udhar.forEach((u) => {
        if (u.accountId === id) u.accountId = fallback;
      });
      state.accounts.splice(idx, 1);
      save();
      return { reassigned, fallbackId: fallback };
    },

    // Lend & Borrow (Udhar)
    addUdhar(data) {
      const now = Date.now();
      const amount = Math.round(Number(data.amount) * 100) / 100;
      const defaultAccId = state.accounts[0] ? state.accounts[0].id : "acc_bank";
      const rec = {
        id: genId("ud"),
        kind: data.kind === "borrowed" ? "borrowed" : "lent",
        person: String(data.person || "").trim().slice(0, 60),
        amount,
        settledAmount: Math.min(amount, Math.max(0, Math.round((Number(data.settledAmount) || 0) * 100) / 100)),
        date: data.date || todayISO(),
        dueDate: /^\d{4}-\d{2}-\d{2}$/.test(data.dueDate || "") ? data.dueDate : "",
        paymentMethod: VALID_METHOD_IDS.has(data.paymentMethod) ? data.paymentMethod : "upi",
        accountId: state.accounts.some((a) => a.id === data.accountId) ? data.accountId : defaultAccId,
        note: String(data.note || "").trim().slice(0, 240),
        createdAt: now,
        updatedAt: now,
      };
      state.udhar.push(rec);
      save();
      return rec;
    },

    updateUdhar(id, patch) {
      const idx = state.udhar.findIndex((u) => u.id === id);
      if (idx === -1) return null;
      const cur = state.udhar[idx];
      const amount = Math.round(Number(patch.amount ?? cur.amount) * 100) / 100;
      const settled = Math.min(amount, Math.max(0, Math.round((Number(patch.settledAmount ?? cur.settledAmount) || 0) * 100) / 100));
      state.udhar[idx] = {
        ...cur,
        kind: patch.kind === "borrowed" ? "borrowed" : "lent",
        person: String(patch.person ?? cur.person).trim().slice(0, 60),
        amount,
        settledAmount: settled,
        date: patch.date || cur.date,
        dueDate: /^\d{4}-\d{2}-\d{2}$/.test(patch.dueDate || "") ? patch.dueDate : "",
        paymentMethod: VALID_METHOD_IDS.has(patch.paymentMethod) ? patch.paymentMethod : cur.paymentMethod,
        accountId: state.accounts.some((a) => a.id === patch.accountId) ? patch.accountId : cur.accountId,
        note: String(patch.note ?? cur.note).trim().slice(0, 240),
        updatedAt: Date.now(),
      };
      save();
      return state.udhar[idx];
    },

    settleUdhar(id, amountToAdd = null) {
      const idx = state.udhar.findIndex((u) => u.id === id);
      if (idx === -1) return null;
      const cur = state.udhar[idx];
      if (amountToAdd === null) {
        cur.settledAmount = cur.amount;
      } else {
        cur.settledAmount = Math.min(cur.amount, Math.max(0, Math.round(((cur.settledAmount || 0) + Number(amountToAdd)) * 100) / 100));
      }
      cur.updatedAt = Date.now();
      save();
      return cur;
    },

    reopenUdhar(id) {
      const idx = state.udhar.findIndex((u) => u.id === id);
      if (idx === -1) return null;
      state.udhar[idx].settledAmount = 0;
      state.udhar[idx].updatedAt = Date.now();
      save();
      return state.udhar[idx];
    },

    deleteUdhar(id) {
      const idx = state.udhar.findIndex((u) => u.id === id);
      if (idx === -1) return null;
      const [removed] = state.udhar.splice(idx, 1);
      save();
      return removed;
    },

    restoreUdhar(rec) {
      if (!rec || !rec.id) return;
      if (!state.udhar.some((u) => u.id === rec.id)) {
        state.udhar.push(rec);
        save();
      }
    },

    // Budget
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

    // Categories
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
          version: 2,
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
        const existingCatIds = new Set(state.categories.map((c) => c.id));
        normalized.categories.forEach((c) => {
          if (!existingCatIds.has(c.id)) {
            state.categories.push(c);
            existingCatIds.add(c.id);
          }
        });
        const existingAccIds = new Set(state.accounts.map((a) => a.id));
        normalized.accounts.forEach((a) => {
          if (!existingAccIds.has(a.id)) {
            state.accounts.push(a);
            existingAccIds.add(a.id);
          }
        });
        const existingTxIds = new Set(state.transactions.map((t) => t.id));
        normalized.transactions.forEach((t) => {
          if (!existingTxIds.has(t.id)) {
            state.transactions.push(t);
            existingTxIds.add(t.id);
          }
        });
        const existingUdIds = new Set(state.udhar.map((u) => u.id));
        (normalized.udhar || []).forEach((u) => {
          if (!existingUdIds.has(u.id)) {
            state.udhar.push(u);
            existingUdIds.add(u.id);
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

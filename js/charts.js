/* My Expenses — Pure SVG interactive charts (zero CDN dependencies, 100% offline) */
(function () {
  function esc(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showTooltip(tipEl, container, clientX, clientY, html) {
    const rect = container.getBoundingClientRect();
    tipEl.innerHTML = html;
    tipEl.classList.add("is-visible");
    const x = Math.min(rect.width - 12, Math.max(12, clientX - rect.left));
    const y = Math.max(12, clientY - rect.top - 10);
    tipEl.style.left = `${x}px`;
    tipEl.style.top = `${y}px`;
  }

  function hideTooltip(tipEl) {
    tipEl.classList.remove("is-visible");
  }

  function ensureTooltip(container) {
    let tip = container.querySelector(".chart-tooltip");
    if (!tip) {
      tip = document.createElement("div");
      tip.className = "chart-tooltip";
      tip.setAttribute("role", "status");
      tip.setAttribute("aria-live", "polite");
      container.appendChild(tip);
    }
    return tip;
  }

  /**
   * Donut Chart — Category Breakdown
   */
  function renderDonut(container, items, totalAmount, opts = {}) {
    container.innerHTML = "";
    const formatINR = window.ExpenseStore.formatINR;
    if (!items || items.length === 0 || totalAmount <= 0) {
      container.innerHTML = `
        <div class="chart-empty">
          ${window.svgIcon("chart", 28)}
          <p>No spending recorded for this month yet.</p>
        </div>`;
      return;
    }

    const size = 216;
    const cx = size / 2;
    const cy = size / 2;
    const r = 78;
    const strokeW = 24;
    const circumference = 2 * Math.PI * r;

    let offset = 0;
    const segments = items.map((item) => {
      const frac = item.amount / totalAmount;
      const segLen = Math.max(1.5, frac * circumference);
      const gap = items.length > 1 ? 2.4 : 0;
      const dash = Math.max(0.8, segLen - gap);
      const seg = { ...item, dash, offset };
      offset += segLen;
      return seg;
    });

    const wrap = document.createElement("div");
    wrap.className = "donut-layout";

    const chartBox = document.createElement("div");
    chartBox.className = "donut-box";

    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
    svg.setAttribute("class", "donut-svg");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Spending breakdown by category");

    // Track ring
    const track = document.createElementNS(svgNS, "circle");
    track.setAttribute("cx", cx);
    track.setAttribute("cy", cy);
    track.setAttribute("r", r);
    track.setAttribute("fill", "none");
    track.setAttribute("stroke", "var(--border-subtle)");
    track.setAttribute("stroke-width", strokeW);
    svg.appendChild(track);

    const center = document.createElement("div");
    center.className = "donut-center";
    const setCenter = (label, value) => {
      center.innerHTML = `<span class="donut-center-label">${esc(label)}</span><strong class="donut-center-value">${esc(value)}</strong>`;
    };
    setCenter("Total Spent", window.ExpenseStore.formatCompactINR(totalAmount));

    const circles = [];
    segments.forEach((seg, idx) => {
      const c = document.createElementNS(svgNS, "circle");
      c.setAttribute("cx", cx);
      c.setAttribute("cy", cy);
      c.setAttribute("r", r);
      c.setAttribute("fill", "none");
      c.setAttribute("stroke", seg.color);
      c.setAttribute("stroke-width", strokeW);
      c.setAttribute("stroke-dasharray", `${seg.dash} ${circumference}`);
      c.setAttribute("stroke-dashoffset", `${-seg.offset}`);
      c.setAttribute("transform", `rotate(-90 ${cx} ${cy})`);
      c.setAttribute("class", "donut-seg");
      c.dataset.idx = String(idx);
      c.style.cursor = "pointer";
      svg.appendChild(c);
      circles.push(c);
    });

    chartBox.appendChild(svg);
    chartBox.appendChild(center);

    const legend = document.createElement("ul");
    legend.className = "donut-legend";

    const highlight = (idx) => {
      circles.forEach((c, i) => {
        c.style.opacity = idx === null || i === idx ? "1" : "0.32";
        c.setAttribute("stroke-width", i === idx ? String(strokeW + 5) : String(strokeW));
      });
      if (idx === null) {
        setCenter("Total Spent", window.ExpenseStore.formatCompactINR(totalAmount));
      } else {
        const s = segments[idx];
        setCenter(s.name, formatINR(s.amount));
      }
    };

    segments.forEach((seg, idx) => {
      const c = circles[idx];
      c.addEventListener("pointerenter", () => highlight(idx));
      c.addEventListener("pointerleave", () => highlight(null));
      c.addEventListener("click", () => opts.onSelect && opts.onSelect(seg.categoryId));

      const li = document.createElement("li");
      li.className = "donut-legend-item";
      li.innerHTML = `
        <button type="button" class="donut-legend-btn">
          <span class="legend-dot" style="background:${esc(seg.color)}"></span>
          <span class="legend-name">${esc(seg.name)}</span>
          <span class="legend-pct">${seg.share.toFixed(0)}%</span>
          <span class="legend-val tabular">${esc(formatINR(seg.amount))}</span>
        </button>`;
      const btn = li.querySelector("button");
      btn.addEventListener("pointerenter", () => highlight(idx));
      btn.addEventListener("pointerleave", () => highlight(null));
      btn.addEventListener("click", () => opts.onSelect && opts.onSelect(seg.categoryId));
      legend.appendChild(li);
    });

    wrap.appendChild(chartBox);
    wrap.appendChild(legend);
    container.appendChild(wrap);
  }

  /**
   * Daily Spending Bar Chart
   */
  function renderDailyBars(container, series, budgetPerDay = 0) {
    container.innerHTML = "";
    const total = series.reduce((s, d) => s + d.amount, 0);
    if (total <= 0) {
      container.innerHTML = `
        <div class="chart-empty">
          ${window.svgIcon("calendar", 28)}
          <p>Daily bars appear as soon as you log an expense.</p>
        </div>`;
      return;
    }

    const tip = ensureTooltip(container);
    const W = 560;
    const H = 205;
    const padL = 44;
    const padR = 10;
    const padT = 16;
    const padB = 28;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;

    const maxVal = Math.max(
      ...series.map((d) => d.amount),
      budgetPerDay > 0 ? budgetPerDay * 1.15 : 0,
      100
    );
    const niceMax = Math.ceil(maxVal / 100) * 100;
    const count = series.length;
    const slotW = innerW / count;
    const barW = Math.max(4, Math.min(14, slotW * 0.62));
    const today = window.ExpenseStore.todayISO();

    const yFor = (v) => padT + innerH - (v / niceMax) * innerH;

    let gridLines = "";
    [0, 0.5, 1].forEach((f) => {
      const val = niceMax * f;
      const y = yFor(val);
      gridLines += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border-subtle)" stroke-dasharray="${f === 0 ? "" : "3 4"}" />`;
      gridLines += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" class="svg-axis-label">${esc(window.ExpenseStore.formatCompactINR(val))}</text>`;
    });

    let paceLine = "";
    if (budgetPerDay > 0 && budgetPerDay <= niceMax) {
      const py = yFor(budgetPerDay);
      paceLine = `<line x1="${padL}" y1="${py}" x2="${W - padR}" y2="${py}" stroke="var(--accent-amber)" stroke-width="1.5" stroke-dasharray="4 4" />`;
    }

    let bars = "";
    let labels = "";
    series.forEach((d, i) => {
      const x = padL + i * slotW + (slotW - barW) / 2;
      const barH = d.amount > 0 ? Math.max(3, (d.amount / niceMax) * innerH) : 2;
      const y = padT + innerH - barH;
      const isOver = budgetPerDay > 0 && d.amount > budgetPerDay;
      const isToday = d.date === today;
      const fill = d.amount <= 0
        ? "var(--surface-hover)"
        : isOver
          ? "var(--expense)"
          : isToday
            ? "var(--accent)"
            : "var(--accent-soft-solid)";

      bars += `<g class="bar-hit" data-i="${i}" style="cursor:pointer">
        <rect x="${padL + i * slotW}" y="${padT}" width="${slotW}" height="${innerH}" fill="transparent"/>
        <rect x="${x}" y="${y}" width="${barW}" height="${barH}" rx="3" fill="${fill}" class="chart-bar"/>
      </g>`;

      if (d.day === 1 || d.day % 5 === 0 || d.day === count) {
        labels += `<text x="${padL + i * slotW + slotW / 2}" y="${H - 8}" text-anchor="middle" class="svg-axis-label">${d.day}</text>`;
      }
    });

    const svgWrap = document.createElement("div");
    svgWrap.className = "svg-chart-wrap";
    svgWrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="line-svg" role="img" aria-label="Daily spending trend">${gridLines}${paceLine}${bars}${labels}</svg>`;
    container.prepend(svgWrap);

    if (budgetPerDay > 0) {
      const legend = document.createElement("div");
      legend.className = "inline-legend";
      legend.innerHTML = `
        <span><i style="background:var(--accent-soft-solid)"></i>Within limit</span>
        <span><i style="background:var(--expense)"></i>Above avg</span>
        <span><i style="width:14px;height:0;border-top:2px dashed var(--accent-amber);border-radius:0;"></i>Avg limit (${esc(window.ExpenseStore.formatCompactINR(budgetPerDay))}/d)</span>`;
      container.appendChild(legend);
    }

    svgWrap.querySelectorAll(".bar-hit").forEach((g) => {
      const d = series[Number(g.dataset.i)];
      const move = (e) => {
        showTooltip(
          tip,
          container,
          e.clientX,
          e.clientY,
          `<strong>${esc(window.ExpenseStore.formatDateLabel(d.date))}</strong><br/><span>${esc(window.ExpenseStore.formatINR(d.amount))}</span>`
        );
      };
      g.addEventListener("pointerenter", move);
      g.addEventListener("pointermove", move);
      g.addEventListener("pointerleave", () => hideTooltip(tip));
    });
  }

  /**
   * 6-Month Grouped Income vs Expense Bar Chart
   */
  function renderSixMonthBars(container, series) {
    container.innerHTML = "";
    const anyData = series.some((s) => s.income > 0 || s.expense > 0);
    if (!anyData) {
      container.innerHTML = `
        <div class="chart-empty">
          ${window.svgIcon("chart", 28)}
          <p>Add income or expenses to compare your last 6 months.</p>
        </div>`;
      return;
    }

    const tip = ensureTooltip(container);
    const W = 580;
    const H = 230;
    const padL = 52;
    const padR = 14;
    const padT = 18;
    const padB = 34;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;

    const maxVal = Math.max(...series.flatMap((s) => [s.income, s.expense]), 100);
    const niceMax = Math.ceil(maxVal / 500) * 500;
    const slotW = innerW / series.length;
    const pairGap = 5;
    const barW = Math.min(24, (slotW * 0.62 - pairGap) / 2);
    const yFor = (v) => padT + innerH - (v / niceMax) * innerH;

    let grid = "";
    [0, 0.33, 0.66, 1].forEach((f) => {
      const val = niceMax * f;
      const y = yFor(val);
      grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border-subtle)" stroke-dasharray="${f === 0 ? "" : "3 4"}" />`;
      grid += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" class="svg-axis-label">${esc(window.ExpenseStore.formatCompactINR(val))}</text>`;
    });

    let bars = "";
    let labels = "";
    series.forEach((s, i) => {
      const centerX = padL + i * slotW + slotW / 2;
      const incX = centerX - barW - pairGap / 2;
      const expX = centerX + pairGap / 2;
      const incH = s.income > 0 ? Math.max(3, (s.income / niceMax) * innerH) : 2;
      const expH = s.expense > 0 ? Math.max(3, (s.expense / niceMax) * innerH) : 2;

      bars += `<g class="month-hit" data-i="${i}" style="cursor:pointer">
        <rect x="${padL + i * slotW}" y="${padT}" width="${slotW}" height="${innerH}" fill="transparent"/>
        <rect x="${incX}" y="${padT + innerH - incH}" width="${barW}" height="${incH}" rx="4" fill="${s.income > 0 ? "var(--accent)" : "var(--surface-hover)"}" class="chart-bar"/>
        <rect x="${expX}" y="${padT + innerH - expH}" width="${barW}" height="${expH}" rx="4" fill="${s.expense > 0 ? "var(--expense)" : "var(--surface-hover)"}" class="chart-bar"/>
      </g>`;
      labels += `<text x="${centerX}" y="${H - 10}" text-anchor="middle" class="svg-axis-label">${esc(s.label)}</text>`;
    });

    const wrap = document.createElement("div");
    wrap.className = "svg-chart-wrap";
    wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="line-svg" role="img" aria-label="6-month income versus expense">${grid}${bars}${labels}</svg>`;
    container.prepend(wrap);

    const legend = document.createElement("div");
    legend.className = "inline-legend";
    legend.innerHTML = `
      <span><i style="background:var(--accent)"></i>Income</span>
      <span><i style="background:var(--expense)"></i>Expense</span>`;
    container.appendChild(legend);

    wrap.querySelectorAll(".month-hit").forEach((g) => {
      const s = series[Number(g.dataset.i)];
      const net = s.income - s.expense;
      const move = (e) => {
        showTooltip(
          tip,
          container,
          e.clientX,
          e.clientY,
          `<strong>${esc(window.ExpenseStore.formatMonthLabel(s.ym, true))}</strong><br/>
           <span style="color:var(--accent)">In: ${esc(window.ExpenseStore.formatINR(s.income))}</span><br/>
           <span style="color:var(--expense)">Out: ${esc(window.ExpenseStore.formatINR(s.expense))}</span><br/>
           <span>Net: ${esc(window.ExpenseStore.formatINR(net, { signed: true }))}</span>`
        );
      };
      g.addEventListener("pointerenter", move);
      g.addEventListener("pointermove", move);
      g.addEventListener("pointerleave", () => hideTooltip(tip));
    });
  }

  window.Charts = { renderDonut, renderDailyBars, renderSixMonthBars };
})();

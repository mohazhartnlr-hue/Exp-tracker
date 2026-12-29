/* My Expenses — Theme initializer (runs before first paint to prevent FOUC) */
(function () {
  const THEME_KEY = "myexpenses.theme";
  const DEFAULT_THEME = "dark";

  function getSavedTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === "dark" || saved === "light") return saved;
    } catch (_) {
      // Storage unavailable
    }
    return DEFAULT_THEME;
  }

  function applyTheme(theme) {
    const valid = theme === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = valid;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", valid === "dark" ? "#0B0E14" : "#F5F7FA");
    }
    try {
      localStorage.setItem(THEME_KEY, valid);
    } catch (_) {
      // Ignore quota/privacy errors
    }
    document.dispatchEvent(new CustomEvent("themechange", { detail: { theme: valid } }));
    return valid;
  }

  // Apply immediately
  const initial = getSavedTheme();
  document.documentElement.dataset.theme = initial;

  window.ThemeManager = {
    get: () => (document.documentElement.dataset.theme === "light" ? "light" : "dark"),
    set: applyTheme,
    toggle: () => applyTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light"),
  };
})();

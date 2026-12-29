/* My Expenses — Welcome page controller */
(function () {
  function hydrateIcons() {
    document.querySelectorAll("[data-icon]").forEach((el) => {
      const name = el.getAttribute("data-icon");
      const size = Number(el.getAttribute("data-size")) || 18;
      el.innerHTML = window.svgIcon(name, size);
    });
  }

  function syncThemeButton() {
    const btn = document.getElementById("themeToggle");
    if (!btn) return;
    const isDark = window.ThemeManager.get() === "dark";
    btn.innerHTML = window.svgIcon(isDark ? "sun" : "moon", 18);
    btn.setAttribute("aria-label", isDark ? "Switch to light mode" : "Switch to dark mode");
    btn.setAttribute("title", isDark ? "Switch to light mode" : "Switch to dark mode");
  }

  document.addEventListener("DOMContentLoaded", () => {
    hydrateIcons();
    syncThemeButton();

    const btn = document.getElementById("themeToggle");
    if (btn) {
      btn.addEventListener("click", () => {
        window.ThemeManager.toggle();
        syncThemeButton();
      });
    }

    // PWA Install Prompt handling
    let deferredPrompt = null;
    const heroInstallBtn = document.getElementById("heroInstallBtn");
    const heroInstallLink = document.getElementById("heroInstallLink");
    const sectionInstallBtn = document.getElementById("sectionInstallBtn");

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredPrompt = e;
      if (heroInstallBtn) heroInstallBtn.classList.remove("hidden");
      if (heroInstallLink) heroInstallLink.classList.add("hidden");
      if (sectionInstallBtn) sectionInstallBtn.classList.remove("hidden");
    });

    const triggerInstall = async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      if (heroInstallBtn) heroInstallBtn.classList.add("hidden");
      if (heroInstallLink) heroInstallLink.classList.remove("hidden");
      if (sectionInstallBtn) sectionInstallBtn.classList.add("hidden");
    };

    if (heroInstallBtn) heroInstallBtn.addEventListener("click", triggerInstall);
    if (sectionInstallBtn) sectionInstallBtn.addEventListener("click", triggerInstall);

    // Register Service Worker for offline use (skip file://)
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  });
})();

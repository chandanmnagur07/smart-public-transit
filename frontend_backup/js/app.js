
/**
 * MetroPulse — Application Bootstrap
 * Navigation, Theme, Notifications, Map and Authentication.
 * Scope: City Bus and Metro.
 * Transit tracking and operational data may use simulated demo values.
 */
window.MetroPulseApp = (() => {
  const THEME_KEY = "metropulse_theme";
  const TOKEN_KEY = "metropulse_auth_token";
  const API_BASE = "http://localhost:5000/api";

  let initialized = false;
  let clockInterval = null;
  let mapRefreshTimer = null;
  let currentUser = null;

  window.MetroPulseBackendData = window.MetroPulseBackendData || {
    buses: [],
    metros: [],
    connected: false
  };

  function getElement(...ids) {
    for (const id of ids) {
      const element = document.getElementById(id);
      if (element) return element;
    }
    return null;
  }

  function showToast(message) {
    let container = getElement("toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "toast-container";
      container.className = "toast-container";
      document.body.appendChild(container);
    }

    const toast = document.createElement("div");
    toast.className = "toast";
    toast.setAttribute("role", "status");
    toast.textContent = String(message);
    container.appendChild(toast);

    window.setTimeout(() => {
      toast.classList.add("toast-hide");
      toast.style.opacity = "0";
      window.setTimeout(() => toast.remove(), 300);
    }, 3200);
  }

  function initializeModule(moduleName, moduleObject) {
    if (!moduleObject || typeof moduleObject.init !== "function") {
      console.error(`${moduleName} module is missing or has no init function.`);
      return false;
    }

    try {
      moduleObject.init();
      console.log(`${moduleName} initialized successfully.`);
      return true;
    } catch (error) {
      console.error(`${moduleName} initialization failed:`, error);
      return false;
    }
  }

  function refreshMap() {
    const mapContainer = getElement("transit-map");
    if (!mapContainer || !window.L || !mapContainer._leaflet_id) return;

    if (mapRefreshTimer) clearTimeout(mapRefreshTimer);

    mapRefreshTimer = window.setTimeout(() => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          try {
            const mapInstance = window.MetroPulseTracker?.getMap?.();
            mapInstance?.invalidateSize({ pan: false, animate: false });
          } catch (error) {
            console.warn("Map refresh could not be completed:", error);
          }
        });
      });
    }, 200);
  }

  function switchTab(tabId) {
    if (!tabId) return false;

    const targetPanel = document.getElementById(tabId);
    if (!targetPanel) {
      console.warn("MetroPulse section not found:", tabId);
      return false;
    }

    document.querySelectorAll(".nav-tab, .nav-link[data-target]").forEach(button => {
      const buttonTarget = button.getAttribute("data-target") || button.getAttribute("data-tab");
      const active = buttonTarget === tabId;

      button.classList.toggle("active", active);

      if (button.hasAttribute("aria-selected")) {
        button.setAttribute("aria-selected", String(active));
      }

      if (button.hasAttribute("aria-current")) {
        if (active) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
      }
    });

    document.querySelectorAll(".tab-panel").forEach(panel => {
      const active = panel.id === tabId;
      panel.classList.toggle("active", active);
      panel.hidden = !active;
    });

    if (tabId === "tracker-view" || tabId === "live-map-section") refreshMap();

    if (tabId === "analytics-view" || tabId === "analytics-section") {
      try {
        window.MetroPulseAnalytics?.refresh?.();
      } catch (error) {
        console.error("Analytics refresh failed:", error);
      }
    }

    if (targetPanel.tagName === "SECTION" || targetPanel.classList.contains("content-section")) {
      targetPanel.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    return true;
  }

  function prefillTicketFromRoute(fromId, toId, tier) {
    let prefilled = false;

    try {
      const ticketModule = window.MetroPulseTicketing;
      if (ticketModule && typeof ticketModule.prefillTicket === "function") {
        ticketModule.prefillTicket(fromId, toId, tier);
        prefilled = true;
      } else {
        console.warn("Ticketing prefill function is unavailable.");
      }
    } catch (error) {
      console.error("Could not load route into ticket checkout:", error);
    }

    if (switchTab("ticket-section")) {
      getElement("ticket-section")?.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    }

    showToast(prefilled ? "Route loaded into Ticket checkout." : "Ticket section opened. Please check the ticket details.");
  }

  async function connectBackend() {
    const statusElement = getElement("strip-network-status", "network-status");

    try {
      if (!window.MetroPulseAPI || typeof window.MetroPulseAPI.checkBackendConnection !== "function") {
        throw new Error("MetroPulseAPI is missing. Check services.js.");
      }

      const connected = await window.MetroPulseAPI.checkBackendConnection();
      if (!connected) throw new Error("Backend is not responding.");

      const [buses, metros] = await Promise.all([
        window.MetroPulseAPI.getBuses(),
        window.MetroPulseAPI.getMetros()
      ]);

      window.MetroPulseBackendData.buses = Array.isArray(buses) ? buses : [];
      window.MetroPulseBackendData.metros = Array.isArray(metros) ? metros : [];
      window.MetroPulseBackendData.connected = true;

      if (statusElement) {
        statusElement.textContent = "Backend Connected";
        statusElement.classList.remove("text-danger");
        statusElement.classList.add("text-success");
      }

      console.log("MetroPulse backend connected successfully.");
      console.log("City Bus records:", window.MetroPulseBackendData.buses);
      console.log("Metro records:", window.MetroPulseBackendData.metros);

      showToast(`Backend connected: ${window.MetroPulseBackendData.buses.length} buses and ${window.MetroPulseBackendData.metros.length} metro records loaded.`);
      return true;
    } catch (error) {
      window.MetroPulseBackendData.connected = false;
      window.MetroPulseBackendData.buses = [];
      window.MetroPulseBackendData.metros = [];

      console.error("Backend connection error:", error);

      if (statusElement) {
        statusElement.textContent = "Demo Mode";
        statusElement.classList.remove("text-success");
        statusElement.classList.add("text-danger");
      }

      showToast("Backend unavailable. Dashboard is using local demo data.");
      return false;
    }
  }

  // AUTHENTICATION — FR1

  function getToken() {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch (error) {
      console.warn("Authentication storage is unavailable.");
      return null;
    }
  }

  function saveToken(token) {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch (error) {
      throw new Error("Could not save your login session in this browser.");
    }
  }

  function clearToken() {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch (error) {
      console.warn("Could not clear the saved login session.");
    }
  }

  async function authRequest(path, options = {}) {
    const token = getToken();
    const headers = {
      "Content-Type": "application/json",
      ...(options.headers || {})
    };

    if (token) headers.Authorization = `Bearer ${token}`;

    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers
    });

    let data = {};
    try {
      data = await response.json();
    } catch (error) {
      throw new Error("The server returned an invalid response.");
    }

    if (!response.ok || data.success === false) {
      throw new Error(data.message || `Request failed (${response.status}).`);
    }

    return data;
  }

  function showAuthMessage(message, isError = false) {
    const element = getElement("auth-message");
    if (!element) return;

    element.textContent = message;
    element.classList.toggle("error", isError);
    element.classList.toggle("success", !isError);
    element.hidden = false;
  }

  function clearAuthMessage() {
    const element = getElement("auth-message");
    if (!element) return;

    element.textContent = "";
    element.hidden = true;
    element.classList.remove("error", "success");
  }

  function showAuthPanel(panelName) {
    const panels = {
      login: "login-panel",
      register: "register-panel",
      profile: "profile-panel"
    };

    Object.values(panels).forEach(id => {
      const panel = getElement(id);
      if (panel) panel.hidden = id !== panels[panelName];
    });

    const title = getElement("auth-modal-title");
    if (title) {
      title.textContent = panelName === "register"
        ? "Create Account"
        : panelName === "profile"
          ? "My Profile"
          : "Login";
    }

    clearAuthMessage();
  }

  function openAuthModal(panelName = "login") {
    const modal = getElement("auth-modal");
    if (!modal) {
      showToast("Authentication window is unavailable.");
      return;
    }

    modal.hidden = false;
    modal.classList.add("active");
    modal.setAttribute("aria-hidden", "false");
    showAuthPanel(panelName);
  }

  function closeAuthModal() {
    const modal = getElement("auth-modal");
    if (!modal) return;

    modal.classList.remove("active");
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    clearAuthMessage();
  }

  function updateAuthHeader(user) {
    currentUser = user || null;

    const loginButton = getElement("login-open-btn");
    const registerButton = getElement("register-open-btn");
    const profileButton = getElement("profile-open-btn");
    const logoutButton = getElement("logout-btn");
    const userName = getElement("auth-user-name");

    const loggedIn = Boolean(currentUser);

    if (loginButton) loginButton.hidden = loggedIn;
    if (registerButton) registerButton.hidden = loggedIn;
    if (profileButton) profileButton.hidden = !loggedIn;
    if (logoutButton) logoutButton.hidden = !loggedIn;

    if (userName) {
      userName.textContent = loggedIn ? `Hi, ${currentUser.name}` : "";
      userName.hidden = !loggedIn;
    }
  }

  async function restoreSession() {
    const token = getToken();
    if (!token) {
      updateAuthHeader(null);
      return;
    }

    try {
      const result = await authRequest("/auth/me");
      updateAuthHeader(result.user);
    } catch (error) {
      clearToken();
      updateAuthHeader(null);
      console.warn("Saved login session could not be restored:", error.message);
    }
  }

  async function handleLogin(event) {
    event.preventDefault();

    const email = getElement("login-email")?.value.trim();
    const password = getElement("login-password")?.value;

    if (!email || !password) {
      showAuthMessage("Enter your email and password.", true);
      return;
    }

    const submitButton = event.submitter;
    if (submitButton) submitButton.disabled = true;

    try {
      const result = await authRequest("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password })
      });

      if (!result.token || !result.user) {
        throw new Error("The server did not return a valid login session.");
      }

      saveToken(result.token);
      updateAuthHeader(result.user);
      closeAuthModal();
      getElement("login-form")?.reset();
      showToast(`Welcome, ${result.user.name}!`);
    } catch (error) {
      showAuthMessage(error.message || "Login failed. Please try again.", true);
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  }

  async function handleRegister(event) {
    event.preventDefault();

    const name = getElement("register-name")?.value.trim();
    const email = getElement("register-email")?.value.trim();
    const phone = getElement("register-phone")?.value.trim();
    const password = getElement("register-password")?.value;

    if (!name || !email || !password) {
      showAuthMessage("Name, email and password are required.", true);
      return;
    }

    if (password.length < 8) {
      showAuthMessage("Password must contain at least 8 characters.", true);
      return;
    }

    const submitButton = event.submitter;
    if (submitButton) submitButton.disabled = true;

    try {
      const result = await authRequest("/auth/register", {
        method: "POST",
        body: JSON.stringify({ name, email, phone, password })
      });

      getElement("register-form")?.reset();
      showAuthPanel("login");
      const loginEmail = getElement("login-email");
      if (loginEmail) loginEmail.value = email;

      showAuthMessage(result.message || "Account created. Please log in.");
    } catch (error) {
      showAuthMessage(error.message || "Registration failed. Please try again.", true);
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  }

  async function handleProfileUpdate(event) {
    event.preventDefault();

    const name = getElement("profile-name")?.value.trim();
    const email = getElement("profile-email")?.value.trim();
    const phone = getElement("profile-phone")?.value.trim();

    if (!name || !email) {
      showAuthMessage("Name and email are required.", true);
      return;
    }

    const submitButton = event.submitter;
    if (submitButton) submitButton.disabled = true;

    try {
      const result = await authRequest("/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ name, email, phone })
      });

      updateAuthHeader(result.user);
      showAuthMessage(result.message || "Profile updated successfully.");
      showToast("Profile updated successfully.");
    } catch (error) {
      showAuthMessage(error.message || "Profile update failed.", true);
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  }

  async function openProfile() {
    if (!currentUser) {
      openAuthModal("login");
      return;
    }

    openAuthModal("profile");

    try {
      const result = await authRequest("/auth/me");
      updateAuthHeader(result.user);

      const user = result.user;
      if (getElement("profile-name")) getElement("profile-name").value = user.name || "";
      if (getElement("profile-email")) getElement("profile-email").value = user.email || "";
      if (getElement("profile-phone")) getElement("profile-phone").value = user.phone || "";
    } catch (error) {
      showAuthMessage(error.message || "Could not load your profile.", true);
      if (error.message?.toLowerCase().includes("log in")) {
        clearToken();
        updateAuthHeader(null);
      }
    }
  }

  async function handleLogout() {
    try {
      if (getToken()) {
        await authRequest("/auth/logout", { method: "POST" });
      }
    } catch (error) {
      console.warn("Server logout request failed:", error.message);
    } finally {
      clearToken();
      updateAuthHeader(null);
      closeAuthModal();
      showToast("You have been logged out.");
    }
  }

  function initAuthentication() {
    const loginButton = getElement("login-open-btn");
    const registerButton = getElement("register-open-btn");
    const profileButton = getElement("profile-open-btn");
    const logoutButton = getElement("logout-btn");
    const closeButton = getElement("auth-close-btn");

    loginButton?.addEventListener("click", () => openAuthModal("login"));
    registerButton?.addEventListener("click", () => openAuthModal("register"));
    profileButton?.addEventListener("click", openProfile);
    logoutButton?.addEventListener("click", handleLogout);
    closeButton?.addEventListener("click", closeAuthModal);

    document.querySelectorAll("[data-auth-close]").forEach(element => {
      element.addEventListener("click", event => {
        if (event.target === element) closeAuthModal();
      });
    });

    getElement("show-register-btn")?.addEventListener("click", () => showAuthPanel("register"));
    getElement("show-login-btn")?.addEventListener("click", () => showAuthPanel("login"));

    getElement("login-form")?.addEventListener("submit", handleLogin);
    getElement("register-form")?.addEventListener("submit", handleRegister);
    getElement("profile-form")?.addEventListener("submit", handleProfileUpdate);

    document.addEventListener("keydown", event => {
      if (event.key === "Escape") closeAuthModal();
    });

    updateAuthHeader(null);
    restoreSession();
  }

  // THEME MANAGEMENT

  function initTheme() {
    const toggle = getElement("theme-toggle");
    const icon = getElement("theme-icon");

    let savedTheme = "light";

    try {
      const storedTheme = localStorage.getItem(THEME_KEY);
      if (storedTheme === "dark" || storedTheme === "light") savedTheme = storedTheme;
    } catch (error) {
      console.warn("Theme storage is unavailable.");
    }

    function applyTheme(theme) {
      const selectedTheme = theme === "dark" ? "dark" : "light";

      document.documentElement.setAttribute("data-theme", selectedTheme);

      if (toggle) {
        const label = selectedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme";
        toggle.setAttribute("aria-label", label);
        toggle.setAttribute("title", label);
      }

      if (icon) icon.textContent = selectedTheme === "dark" ? "☀️" : "🌙";

      try {
        window.MetroPulseAnalytics?.refresh?.();
      } catch (error) {
        console.error("Analytics theme refresh failed:", error);
      }

      refreshMap();
    }

    applyTheme(savedTheme);

    if (toggle && !toggle.dataset.themeInitialized) {
      toggle.dataset.themeInitialized = "true";

      toggle.addEventListener("click", () => {
        const currentTheme = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
        const nextTheme = currentTheme === "dark" ? "light" : "dark";

        try {
          localStorage.setItem(THEME_KEY, nextTheme);
        } catch (error) {
          console.warn("Could not save theme preference.");
        }

        applyTheme(nextTheme);
      });
    }
  }

  // LIVE DATE AND TIME

  function initClock() {
    const clockElement = getElement("live-clock", "current-date-time");
    if (!clockElement) return;

    function tick() {
      clockElement.textContent = new Date().toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "medium"
      });
    }

    tick();
    if (clockInterval) clearInterval(clockInterval);
    clockInterval = setInterval(tick, 1000);
  }

  // NAVIGATION EVENT LISTENERS

  function initNavigation() {
    document.querySelectorAll(".nav-tab, .nav-link[data-target]").forEach(button => {
      if (button.dataset.navigationInitialized) return;
      button.dataset.navigationInitialized = "true";

      button.addEventListener("click", () => {
        const target = button.getAttribute("data-target") || button.getAttribute("data-tab");
        switchTab(target);
      });
    });

    document.querySelectorAll("button[data-jump-tab], button[data-target]").forEach(button => {
      if (button.classList.contains("nav-tab") || button.classList.contains("nav-link")) return;
      if (button.dataset.jumpInitialized) return;

      button.dataset.jumpInitialized = "true";
      button.addEventListener("click", () => {
        const target = button.getAttribute("data-jump-tab") || button.getAttribute("data-target");
        switchTab(target);
      });
    });
  }

  // INITIALIZE APPLICATION

  function init() {
    if (initialized) return;
    initialized = true;

    console.log("Starting MetroPulse application...");

    try {
      initNavigation();
      initAuthentication();
      initClock();
      initTheme();
    } catch (error) {
      console.error("Application setup failed:", error);
    }

    initializeModule("MetroPulse Tracker", window.MetroPulseTracker);
    initializeModule("MetroPulse Planner", window.MetroPulsePlanner);
    initializeModule("MetroPulse Ticketing", window.MetroPulseTicketing);
    initializeModule("MetroPulse Analytics", window.MetroPulseAnalytics);
    initializeModule("MetroPulse Services", window.MetroPulseServices);

    connectBackend();
    console.log("MetroPulse initialization completed.");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

  return {
    init,
    switchTab,
    showToast,
    prefillTicketFromRoute,
    connectBackend,
    refreshMap,
    openAuthModal,
    closeAuthModal
  };
})();

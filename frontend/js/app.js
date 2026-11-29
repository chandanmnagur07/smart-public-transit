
window.MetroPulseApp = (() => {
  "use strict";

  const THEME_KEY = "metropulse_theme";
  const API_BASE = ["localhost", "127.0.0.1"].includes(location.hostname) || location.protocol === "file:"
    ? "http://localhost:5000/api"
    : "https://smart-public-transit-api.onrender.com/api";

  let initialized = false;
  let clockInterval = null;
  let mapRefreshTimer = null;
  let currentUser = null;
  let authListenerInitialized = false;

  window.MetroPulseBackendData = window.MetroPulseBackendData || {
    buses: [],
    metros: [],
    connected: false
  };

  const getElement = (...ids) =>
    ids.map(id => document.getElementById(id)).find(Boolean) || null;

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

    setTimeout(() => {
      toast.classList.add("toast-hide");
      toast.style.opacity = "0";
      setTimeout(() => toast.remove(), 300);
    }, 3200);
  }

  function initializeModule(name, module) {
    if (!module || typeof module.init !== "function") {
      console.error(`${name} module is missing or has no init function.`);
      return false;
    }

    try {
      module.init();
      return true;
    } catch (error) {
      console.error(`${name} initialization failed:`, error);
      return false;
    }
  }

  function refreshMap() {
    const container = getElement("transit-map");
    if (!container || !window.L || !container._leaflet_id) return;

    clearTimeout(mapRefreshTimer);

    mapRefreshTimer = setTimeout(() => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          try {
            window.MetroPulseTracker?.getMap?.()?.invalidateSize({
              pan: false,
              animate: false
            });
          } catch (error) {
            console.warn("Map refresh failed:", error);
          }
        });
      });
    }, 200);
  }

  function switchTab(tabId) {
    if (!tabId) return false;

    const target = document.getElementById(tabId);

    if (!target) {
      console.warn("Section not found:", tabId);
      return false;
    }

    document.querySelectorAll(".nav-tab, .nav-link[data-target]").forEach(button => {
      const active = (button.dataset.target || button.dataset.tab) === tabId;
      button.classList.toggle("active", active);

      if (button.hasAttribute("aria-selected")) {
        button.setAttribute("aria-selected", String(active));
      }

      if (button.hasAttribute("aria-current")) {
        active
          ? button.setAttribute("aria-current", "page")
          : button.removeAttribute("aria-current");
      }
    });

    document.querySelectorAll(".tab-panel").forEach(panel => {
      const active = panel.id === tabId;
      panel.classList.toggle("active", active);
      panel.hidden = !active;
    });

    if (["tracker-view", "live-map-section"].includes(tabId)) {
      refreshMap();
    }

    if (["analytics-view", "analytics-section"].includes(tabId)) {
      try {
        window.MetroPulseAnalytics?.refresh?.();
      } catch (error) {
        console.error("Analytics refresh failed:", error);
      }
    }

    if (
      target.tagName === "SECTION" ||
      target.classList.contains("content-section")
    ) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    return true;
  }

  function prefillTicketFromRoute(fromId, toId, tier) {
    let success = false;

    try {
      const ticketing = window.MetroPulseTicketing;

      if (typeof ticketing?.prefillTicket === "function") {
        ticketing.prefillTicket(fromId, toId, tier);
        success = true;
      }
    } catch (error) {
      console.error("Ticket prefill failed:", error);
    }

    switchTab("ticket-section");

    showToast(success
      ? "Route loaded into ticket checkout."
      : "Ticket section opened. Check the ticket details."
    );
  }

  async function connectBackend() {
    const status = getElement("strip-network-status", "network-status");

    try {
      const api = window.MetroPulseAPI;

      if (typeof api?.checkBackendConnection !== "function") {
        throw new Error("MetroPulseAPI is unavailable. Check services.js.");
      }

      if (!await api.checkBackendConnection()) {
        throw new Error("Backend is not responding.");
      }

      const [buses, metros] = await Promise.all([
        api.getBuses(),
        api.getMetros()
      ]);

      window.MetroPulseBackendData = {
        buses: Array.isArray(buses) ? buses : [],
        metros: Array.isArray(metros) ? metros : [],
        connected: true
      };

      if (status) {
        status.textContent = "Backend Connected";
        status.classList.remove("text-danger");
        status.classList.add("text-success");
      }

      showToast(
        `Backend connected: ${window.MetroPulseBackendData.buses.length} buses and ${window.MetroPulseBackendData.metros.length} metro records loaded.`
      );

      return true;
    } catch (error) {
      window.MetroPulseBackendData = {
        buses: [],
        metros: [],
        connected: false
      };

      console.error("Backend connection failed:", error);

      if (status) {
        status.textContent = "Offline Mode";
        status.classList.remove("text-success");
        status.classList.add("text-danger");
      }

      showToast("Backend unavailable. Local transit data remains available.");
      return false;
    }
  }

  function getFirebaseAuth() {
    return window.metroPulseFirebaseAuth || null;
  }

  function getAuthErrorMessage(error) {
    const messages = {
      "auth/invalid-email": "Enter a valid email address.",
      "auth/invalid-credential": "Incorrect email or password.",
      "auth/user-not-found": "No account was found with this email.",
      "auth/wrong-password": "Incorrect password.",
      "auth/email-already-in-use": "This email is already registered. Please login.",
      "auth/weak-password": "Use a password with at least 8 characters.",
      "auth/operation-not-allowed": "Email and password login is not enabled in Firebase.",
      "auth/network-request-failed": "Network error. Check your internet connection.",
      "auth/too-many-requests": "Too many attempts. Please try again later.",
      "auth/user-disabled": "This account has been disabled.",
      "auth/invalid-api-key": "Check your Firebase configuration.",
      "auth/app-not-authorized": "This website is not authorized in Firebase."
    };

    return messages[error?.code] ||
      error?.message?.replace(/^Firebase:\s*/i, "") ||
      "Authentication failed. Please try again.";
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

  function setFormLoading(form, loading) {
    const button = form?.querySelector('button[type="submit"]');
    if (!button) return;

    if (loading) {
      button.dataset.originalText = button.textContent;
      button.disabled = true;
      button.textContent = "Please wait...";
    } else {
      button.disabled = false;

      if (button.dataset.originalText) {
        button.textContent = button.dataset.originalText;
        delete button.dataset.originalText;
      }
    }
  }

  function showAuthPanel(name) {
    const panels = {
      login: "login-panel",
      register: "register-panel",
      profile: "profile-panel"
    };

    Object.values(panels).forEach(id => {
      const panel = getElement(id);
      if (panel) panel.hidden = id !== panels[name];
    });

    const title = getElement("auth-modal-title");

    if (title) {
      title.textContent = name === "register"
        ? "Create Account"
        : name === "profile" ? "My Profile" : "Login";
    }

    clearAuthMessage();
  }

  function openAuthModal(name = "login") {
    const modal = getElement("auth-modal");

    if (!modal) {
      showToast("Authentication window is unavailable.");
      return;
    }

    modal.hidden = false;
    modal.classList.add("active");
    modal.setAttribute("aria-hidden", "false");
    showAuthPanel(name);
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

    const loggedIn = Boolean(currentUser);
    const login = getElement("login-open-btn");
    const register = getElement("register-open-btn");
    const profile = getElement("profile-open-btn");
    const logout = getElement("logout-btn");
    const name = getElement("auth-user-name");

    if (login) login.hidden = loggedIn;
    if (register) register.hidden = loggedIn;
    if (profile) profile.hidden = !loggedIn;
    if (logout) logout.hidden = !loggedIn;

    if (name) {
      name.textContent = loggedIn
        ? `Hi, ${currentUser.name || currentUser.displayName || currentUser.email || "Passenger"}`
        : "";
      name.hidden = !loggedIn;
    }
  }

  async function profileRequest(path, options = {}) {
    const user = getFirebaseAuth()?.currentUser;

    if (!user) {
      throw new Error("Please sign in again.");
    }

    const token = await user.getIdToken();

    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
        Authorization: `Bearer ${token}`
      }
    });

    let data;

    try {
      data = await response.json();
    } catch {
      throw new Error("The server returned an invalid response.");
    }

    if (!response.ok || data.success === false) {
      throw new Error(data.message || `Request failed (${response.status}).`);
    }

    return data;
  }

  async function syncUserProfile(user) {
    if (!user) return null;

    try {
      const result = await profileRequest("/auth/me");

      if (getFirebaseAuth()?.currentUser?.uid !== user.uid) {
        return null;
      }

      const profile = result.user || {};

      updateAuthHeader({
        name: profile.name || user.displayName || "",
        email: profile.email || user.email || "",
        displayName: profile.name || user.displayName || ""
      });

      return profile;
    } catch (error) {
      console.error("Profile synchronization failed:", error);
      showToast("Your account is signed in, but profile synchronization failed.");
      return null;
    }
  }

  async function handleLogin(event) {
    event.preventDefault();

    const auth = getFirebaseAuth();
    const form = event.currentTarget;

    if (!auth) {
      showAuthMessage("Firebase is not initialized. Check index.html and firebase-config.js.", true);
      return;
    }

    const email = getElement("login-email")?.value.trim();
    const password = getElement("login-password")?.value;

    if (!email || !password) {
      showAuthMessage("Enter your email and password.", true);
      return;
    }

    setFormLoading(form, true);

    try {
      const credential = await auth.signInWithEmailAndPassword(email, password);

      await syncUserProfile(credential.user);

      showToast("Login successful. Welcome to MetroPulse!");
      closeAuthModal();
    } catch (error) {
      console.error("Login failed:", error);
      showAuthMessage(getAuthErrorMessage(error), true);
    } finally {
      setFormLoading(form, false);
    }
  }

  async function handleRegister(event) {
    event.preventDefault();

    const auth = getFirebaseAuth();
    const form = event.currentTarget;

    if (!auth) {
      showAuthMessage("Firebase is not initialized. Check index.html and firebase-config.js.", true);
      return;
    }

    const name = getElement("register-name")?.value.trim();
    const email = getElement("register-email")?.value.trim();
    const phone = getElement("register-phone")?.value.trim() || "";
    const password = getElement("register-password")?.value;

    if (!name || name.length < 2 || name.length > 60) {
      showAuthMessage("Name must contain 2 to 60 characters.", true);
      return;
    }

    if (!email) {
      showAuthMessage("Enter your email address.", true);
      return;
    }

    if (!password || password.length < 8) {
      showAuthMessage("Password must contain at least 8 characters.", true);
      return;
    }

    if (phone && !/^\+?[0-9]{7,15}$/.test(phone)) {
      showAuthMessage("Enter a valid phone number.", true);
      return;
    }

    setFormLoading(form, true);

    try {
      const credential = await auth.createUserWithEmailAndPassword(email, password);

      await credential.user.updateProfile({
        displayName: name
      });

      let profileSaved = false;

      try {
        await profileRequest("/auth/me", {
          method: "PATCH",
          body: JSON.stringify({ name, phone })
        });

        profileSaved = true;
      } catch (error) {
        console.error("Registration profile synchronization failed:", error);
      }

      closeAuthModal();

      showToast(profileSaved
        ? "Account created and profile saved successfully."
        : "Account created. Profile synchronization needs attention."
      );
    } catch (error) {
      console.error("Registration failed:", error);
      showAuthMessage(getAuthErrorMessage(error), true);
    } finally {
      setFormLoading(form, false);
    }
  }

  async function handleLogout() {
    const auth = getFirebaseAuth();

    if (!auth) {
      showToast("Firebase authentication is unavailable.");
      return;
    }

    try {
      await auth.signOut();
      updateAuthHeader(null);
      closeAuthModal();
      showToast("You have been logged out successfully.");
    } catch (error) {
      console.error("Logout failed:", error);
      showToast(getAuthErrorMessage(error));
    }
  }

  function initFirebaseAuthState() {
    const auth = getFirebaseAuth();

    if (!auth) {
      console.error("Firebase Auth is unavailable. Check script loading order.");
      updateAuthHeader(null);
      return;
    }

    if (authListenerInitialized) return;
    authListenerInitialized = true;

    auth.onAuthStateChanged(async user => {
      updateAuthHeader(user);

      if (user) {
        closeAuthModal();

        window.dispatchEvent(new CustomEvent("metropulse-authenticated", {
          detail: {
            uid: user.uid,
            email: user.email,
            name: user.displayName || "Passenger"
          }
        }));

        await syncUserProfile(user);
      } else {
        currentUser = null;
        updateAuthHeader(null);

        window.dispatchEvent(new CustomEvent("metropulse-logged-out"));
      }
    }, error => {
      console.error("Authentication state error:", error);
      updateAuthHeader(null);
      showToast(getAuthErrorMessage(error));
    });
  }

  async function openProfile() {
    const firebaseUser = getFirebaseAuth()?.currentUser;

    if (!firebaseUser) {
      showToast("Please sign in first.");
      return;
    }

    openAuthModal("profile");

    try {
      const result = await profileRequest("/auth/me");

      if (getFirebaseAuth()?.currentUser?.uid !== firebaseUser.uid) {
        return;
      }

      const user = result.user || {};

      updateAuthHeader({
        name: user.name || firebaseUser.displayName || firebaseUser.email,
        email: firebaseUser.email
      });

      const name = getElement("profile-name");
      const email = getElement("profile-email");
      const phone = getElement("profile-phone");

      if (name) {
        name.value = user.name || firebaseUser.displayName || "";
      }

      if (email) {
        email.value = user.email || firebaseUser.email || "";
        email.readOnly = true;
      }

      if (phone) {
        phone.value = user.phone || "";
      }
    } catch (error) {
      showAuthMessage(error.message || "Could not load your profile.", true);
    }
  }

  async function handleProfileUpdate(event) {
    event.preventDefault();

    const user = getFirebaseAuth()?.currentUser;

    if (!user) {
      showAuthMessage("Please sign in again.", true);
      return;
    }

    const name = getElement("profile-name")?.value.trim();
    const phone = getElement("profile-phone")?.value.trim() || "";

    if (!name || name.length < 2 || name.length > 60) {
      showAuthMessage("Name must contain 2 to 60 characters.", true);
      return;
    }

    if (phone && !/^\+?[0-9]{7,15}$/.test(phone)) {
      showAuthMessage("Enter a valid phone number.", true);
      return;
    }

    const button = event.submitter;

    if (button) button.disabled = true;

    try {
      const result = await profileRequest("/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ name, phone })
      });

      if (getFirebaseAuth()?.currentUser?.uid !== user.uid) {
        return;
      }

      await user.updateProfile({ displayName: name });

      updateAuthHeader({
        name,
        displayName: name,
        email: user.email
      });

      showAuthMessage(result.message || "Profile updated successfully.");
      showToast("Profile updated successfully.");
    } catch (error) {
      showAuthMessage(error.message || "Profile update failed.", true);
    } finally {
      if (button) button.disabled = false;
    }
  }

  function initFirebaseProfile() {
    getElement("login-open-btn")?.addEventListener("click", () => openAuthModal("login"));
    getElement("register-open-btn")?.addEventListener("click", () => openAuthModal("register"));
    getElement("profile-open-btn")?.addEventListener("click", openProfile);
    getElement("logout-btn")?.addEventListener("click", handleLogout);
    getElement("auth-close-btn")?.addEventListener("click", closeAuthModal);
    getElement("login-form")?.addEventListener("submit", handleLogin);
    getElement("register-form")?.addEventListener("submit", handleRegister);
    getElement("profile-form")?.addEventListener("submit", handleProfileUpdate);

    getElement("show-register-btn")?.addEventListener("click", () => openAuthModal("register"));
    getElement("show-login-btn")?.addEventListener("click", () => openAuthModal("login"));

    document.querySelectorAll("[data-auth-close]").forEach(element => {
      element.addEventListener("click", event => {
        if (event.target === element) closeAuthModal();
      });
    });

    document.addEventListener("keydown", event => {
      if (event.key === "Escape") closeAuthModal();
    });

    initFirebaseAuthState();
  }

  function initTheme() {
    const toggle = getElement("theme-toggle");
    const icon = getElement("theme-icon");

    let theme = "light";

    try {
      const saved = localStorage.getItem(THEME_KEY);

      if (saved === "dark" || saved === "light") {
        theme = saved;
      }
    } catch {
      console.warn("Theme storage is unavailable.");
    }

    function applyTheme(value) {
      const selected = value === "dark" ? "dark" : "light";

      document.documentElement.setAttribute("data-theme", selected);

      if (toggle) {
        const label = selected === "dark"
          ? "Switch to light theme"
          : "Switch to dark theme";

        toggle.setAttribute("aria-label", label);
        toggle.setAttribute("title", label);
      }

      if (icon) {
        icon.textContent = selected === "dark" ? "☀️" : "🌙";
      }

      try {
        window.MetroPulseAnalytics?.refresh?.();
      } catch (error) {
        console.error("Analytics theme refresh failed:", error);
      }

      refreshMap();
    }

    applyTheme(theme);

    if (toggle && !toggle.dataset.themeInitialized) {
      toggle.dataset.themeInitialized = "true";

      toggle.addEventListener("click", () => {
        const next = document.documentElement.getAttribute("data-theme") === "dark"
          ? "light"
          : "dark";

        try {
          localStorage.setItem(THEME_KEY, next);
        } catch {
          console.warn("Could not save theme preference.");
        }

        applyTheme(next);
      });
    }
  }

  function initClock() {
    const clock = getElement("live-clock", "current-date-time");
    if (!clock) return;

    const tick = () => {
      clock.textContent = new Date().toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "medium"
      });
    };

    tick();
    clearInterval(clockInterval);
    clockInterval = setInterval(tick, 1000);
  }

  function initNavigation() {
    document.querySelectorAll(".nav-tab, .nav-link[data-target]").forEach(button => {
      if (button.dataset.navigationInitialized) return;

      button.dataset.navigationInitialized = "true";

      button.addEventListener("click", () => {
        switchTab(button.dataset.target || button.dataset.tab);
      });
    });

    document.querySelectorAll("button[data-jump-tab], button[data-target]").forEach(button => {
      if (
        button.classList.contains("nav-tab") ||
        button.classList.contains("nav-link")
      ) return;

      if (button.dataset.jumpInitialized) return;

      button.dataset.jumpInitialized = "true";

      button.addEventListener("click", () => {
        switchTab(button.dataset.jumpTab || button.dataset.target);
      });
    });
  }

  function init() {
    if (initialized) return;
    initialized = true;

    console.log("Starting MetroPulse...");

    window.addEventListener("metropulse-authenticated", () => {
      connectBackend();
      refreshMap();
    });

    try {
      initNavigation();
      initFirebaseProfile();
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

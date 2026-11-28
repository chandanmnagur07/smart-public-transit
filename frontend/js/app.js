
/**
 * MetroPulse — Application Bootstrap
 * Navigation, Theme, Notifications, Map and Firebase Authentication.
 * Scope: City Bus and Metro.
 * Tracking and operational data may use simulated demo values.
 */

window.MetroPulseApp = (() => {
  const THEME_KEY = "metropulse_theme";
  const API_BASE =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1" ||
    window.location.protocol === "file:"
      ? "http://localhost:5000/api"
      : "/api";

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
      const buttonTarget =
        button.getAttribute("data-target") ||
        button.getAttribute("data-tab");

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

    if (tabId === "tracker-view" || tabId === "live-map-section") {
      refreshMap();
    }

    if (tabId === "analytics-view" || tabId === "analytics-section") {
      try {
        window.MetroPulseAnalytics?.refresh?.();
      } catch (error) {
        console.error("Analytics refresh failed:", error);
      }
    }

    if (
      targetPanel.tagName === "SECTION" ||
      targetPanel.classList.contains("content-section")
    ) {
      targetPanel.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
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

    showToast(
      prefilled
        ? "Route loaded into Ticket checkout."
        : "Ticket section opened. Please check the ticket details."
    );
  }

  // BACKEND CONNECTION

  async function connectBackend() {
    const statusElement = getElement(
      "strip-network-status",
      "network-status"
    );

    try {
      if (
        !window.MetroPulseAPI ||
        typeof window.MetroPulseAPI.checkBackendConnection !== "function"
      ) {
        throw new Error("MetroPulseAPI is missing. Check services.js.");
      }

      const connected =
        await window.MetroPulseAPI.checkBackendConnection();

      if (!connected) {
        throw new Error("Backend is not responding.");
      }

      const [buses, metros] = await Promise.all([
        window.MetroPulseAPI.getBuses(),
        window.MetroPulseAPI.getMetros()
      ]);

      window.MetroPulseBackendData.buses =
        Array.isArray(buses) ? buses : [];

      window.MetroPulseBackendData.metros =
        Array.isArray(metros) ? metros : [];

      window.MetroPulseBackendData.connected = true;

      if (statusElement) {
        statusElement.textContent = "Backend Connected";
        statusElement.classList.remove("text-danger");
        statusElement.classList.add("text-success");
      }

      console.log("MetroPulse backend connected successfully.");
      console.log("City Bus records:", window.MetroPulseBackendData.buses);
      console.log("Metro records:", window.MetroPulseBackendData.metros);

      showToast(
        `Backend connected: ${window.MetroPulseBackendData.buses.length} buses and ${window.MetroPulseBackendData.metros.length} metro records loaded.`
      );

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

      showToast(
        "Backend unavailable. Dashboard is using local demo data."
      );

      return false;
    }
  }

  // FIREBASE AUTHENTICATION AND PROFILE MANAGEMENT

  function getFirebaseAuth() {
    return window.metroPulseFirebaseAuth || null;
  }

  function getAuthErrorMessage(error) {
    const code = error?.code || "";

    const messages = {
      "auth/invalid-email": "Please enter a valid email address.",
      "auth/invalid-credential": "Incorrect email or password.",
      "auth/user-not-found": "No account was found with this email.",
      "auth/wrong-password": "Incorrect password. Please try again.",
      "auth/email-already-in-use": "This email is already registered. Please login.",
      "auth/weak-password": "Password is too weak. Use at least 8 characters.",
      "auth/operation-not-allowed": "Email and password login is not enabled in Firebase.",
      "auth/network-request-failed": "Network error. Check your internet connection.",
      "auth/too-many-requests": "Too many attempts. Please try again later.",
      "auth/user-disabled": "This account has been disabled.",
      "auth/invalid-api-key": "Firebase configuration is invalid. Check firebase-config.js.",
      "auth/app-not-authorized": "This website is not authorized in your Firebase project."
    };

    return messages[code] ||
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
    if (!form) return;

    const button = form.querySelector('button[type="submit"]');

    if (button) {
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
      title.textContent =
        panelName === "register"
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
      const displayName =
        currentUser?.name ||
        currentUser?.displayName ||
        currentUser?.email ||
        "Passenger";

      userName.textContent = loggedIn ? `Hi, ${displayName}` : "";
      userName.hidden = !loggedIn;
    }
  }

  // LOGIN

  async function handleLogin(event) {
    event.preventDefault();

    const auth = getFirebaseAuth();
    const form = event.currentTarget;

    if (!auth) {
      showAuthMessage(
        "Firebase is not initialized. Check the Firebase scripts in index.html.",
        true
      );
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
      await auth.signInWithEmailAndPassword(email, password);

      showToast("Login successful. Welcome to MetroPulse!");
      closeAuthModal();

    } catch (error) {
      console.error("MetroPulse login failed:", error);
      showAuthMessage(getAuthErrorMessage(error), true);
    } finally {
      setFormLoading(form, false);
    }
  }

  // REGISTRATION

  async function handleRegister(event) {
    event.preventDefault();

    const auth = getFirebaseAuth();
    const form = event.currentTarget;

    if (!auth) {
      showAuthMessage(
        "Firebase is not initialized. Check the Firebase scripts in index.html.",
        true
      );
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
      showAuthMessage("Please enter your email address.", true);
      return;
    }

    if (!password || password.length < 8) {
      showAuthMessage("Password must contain at least 8 characters.", true);
      return;
    }

    setFormLoading(form, true);

    try {
      const credential = await auth.createUserWithEmailAndPassword(
        email,
        password
      );

      await credential.user.updateProfile({
        displayName: name
      });

      // Save the optional phone number to the existing backend profile.
      // Authentication remains successful even if the backend is unavailable.
      if (phone) {
        try {
          await profileRequest("/auth/me");

          await profileRequest("/auth/me", {
            method: "PATCH",
            body: JSON.stringify({ name, phone })
          });
        } catch (profileError) {
          console.warn(
            "Optional backend profile save could not be completed:",
            profileError
          );
        }
      }

      showToast("Account created successfully. Welcome to MetroPulse!");
      closeAuthModal();

    } catch (error) {
      console.error("MetroPulse registration failed:", error);
      showAuthMessage(getAuthErrorMessage(error), true);
    } finally {
      setFormLoading(form, false);
    }
  }

  // LOGOUT

  async function handleLogout() {
    const auth = getFirebaseAuth();

    if (!auth) {
      showToast("Firebase authentication is unavailable.");
      return;
    }

    try {
      await auth.signOut();

      closeAuthModal();
      showToast("You have been logged out successfully.");

    } catch (error) {
      console.error("MetroPulse logout failed:", error);
      showToast(getAuthErrorMessage(error));
    }
  }

  // FIREBASE AUTHENTICATION STATE

  function initFirebaseAuthState() {
    const auth = getFirebaseAuth();

    if (!auth) {
      console.error(
        "Firebase Auth is unavailable. Check Firebase SDK and firebase-config.js loading order."
      );

      updateAuthHeader(null);
      return;
    }

    if (authListenerInitialized) return;

    authListenerInitialized = true;

    auth.onAuthStateChanged(user => {
      updateAuthHeader(user);

      if (user) {
        console.log("Firebase user authenticated:", user.email);

        closeAuthModal();

        window.dispatchEvent(
          new CustomEvent("metropulse-authenticated", {
            detail: {
              uid: user.uid,
              email: user.email,
              name: user.displayName || "Passenger"
            }
          })
        );
      } else {
        console.log("No Firebase user is currently signed in.");
        currentUser = null;
      }
    }, error => {
      console.error("Firebase authentication state error:", error);
      updateAuthHeader(null);
      showToast(getAuthErrorMessage(error));
    });
  }

  // BACKEND PROFILE REQUEST WITH FIREBASE ID TOKEN

  async function profileRequest(path, options = {}) {
    const auth = getFirebaseAuth();
    const firebaseUser = auth?.currentUser;

    if (!firebaseUser) {
      throw new Error("Please sign in again.");
    }

    const token = await firebaseUser.getIdToken();

    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
        "Authorization": `Bearer ${token}`
      }
    });

    let data;

    try {
      data = await response.json();
    } catch (error) {
      throw new Error("The server returned an invalid response.");
    }

    if (!response.ok || data.success === false) {
      throw new Error(
        data.message || `Request failed (${response.status}).`
      );
    }

    return data;
  }

  // OPEN PROFILE

  async function openProfile() {
    const auth = getFirebaseAuth();
    const firebaseUser = auth?.currentUser;

    if (!firebaseUser) {
      showToast("Please sign in first.");
      return;
    }

    openAuthModal("profile");

    try {
      const result = await profileRequest("/auth/me");
      const user = result.user || {};

      updateAuthHeader({
        name:
          user.name ||
          firebaseUser.displayName ||
          firebaseUser.email ||
          "Passenger",
        email: firebaseUser.email
      });

      if (getElement("profile-name")) {
        getElement("profile-name").value =
          user.name || firebaseUser.displayName || "";
      }

      if (getElement("profile-email")) {
        getElement("profile-email").value =
          user.email || firebaseUser.email || "";

        getElement("profile-email").readOnly = true;
      }

      if (getElement("profile-phone")) {
        getElement("profile-phone").value = user.phone || "";
      }

    } catch (error) {
      showAuthMessage(
        error.message || "Could not load your profile.",
        true
      );
    }
  }

  // UPDATE PROFILE

  async function handleProfileUpdate(event) {
    event.preventDefault();

    const auth = getFirebaseAuth();
    const firebaseUser = auth?.currentUser;

    if (!firebaseUser) {
      showAuthMessage("Please sign in again.", true);
      return;
    }

    const name = getElement("profile-name")?.value.trim();
    const phone = getElement("profile-phone")?.value.trim() || "";

    if (!name || name.length < 2 || name.length > 60) {
      showAuthMessage(
        "Name must contain 2 to 60 characters.",
        true
      );
      return;
    }

    const submitButton = event.submitter;

    if (submitButton) submitButton.disabled = true;

    try {
      const result = await profileRequest("/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ name, phone })
      });

      await firebaseUser.updateProfile({
        displayName: name
      });

      updateAuthHeader({
        name,
        email: firebaseUser.email
      });

      showAuthMessage(
        result.message || "Profile updated successfully."
      );

      showToast("Profile updated successfully.");

    } catch (error) {
      showAuthMessage(
        error.message || "Profile update failed.",
        true
      );
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  }

  // CONNECT AUTHENTICATION BUTTONS AND FORMS

  function initFirebaseProfile() {
    const loginButton = getElement("login-open-btn");
    const registerButton = getElement("register-open-btn");
    const profileButton = getElement("profile-open-btn");
    const logoutButton = getElement("logout-btn");
    const closeButton = getElement("auth-close-btn");

    // Header buttons
    loginButton?.addEventListener("click", () => {
      openAuthModal("login");
    });

    registerButton?.addEventListener("click", () => {
      openAuthModal("register");
    });

    profileButton?.addEventListener("click", openProfile);
    logoutButton?.addEventListener("click", handleLogout);
    closeButton?.addEventListener("click", closeAuthModal);

    // Login and registration forms
    getElement("login-form")?.addEventListener(
      "submit",
      handleLogin
    );

    getElement("register-form")?.addEventListener(
      "submit",
      handleRegister
    );

    // Switch between login and registration panels
    getElement("show-register-btn")?.addEventListener("click", () => {
      openAuthModal("register");
    });

    getElement("show-login-btn")?.addEventListener("click", () => {
      openAuthModal("login");
    });

    // Profile form
    getElement("profile-form")?.addEventListener(
      "submit",
      handleProfileUpdate
    );

    // Modal backdrop
    document.querySelectorAll("[data-auth-close]").forEach(element => {
      element.addEventListener("click", event => {
        if (event.target === element) {
          closeAuthModal();
        }
      });
    });

    // Escape key closes modal
    document.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        closeAuthModal();
      }
    });

    // Observe Firebase login/logout state
    initFirebaseAuthState();
  }

  // THEME MANAGEMENT

  function initTheme() {
    const toggle = getElement("theme-toggle");
    const icon = getElement("theme-icon");

    let savedTheme = "light";

    try {
      const storedTheme = localStorage.getItem(THEME_KEY);

      if (storedTheme === "dark" || storedTheme === "light") {
        savedTheme = storedTheme;
      }
    } catch (error) {
      console.warn("Theme storage is unavailable.");
    }

    function applyTheme(theme) {
      const selectedTheme = theme === "dark" ? "dark" : "light";

      document.documentElement.setAttribute(
        "data-theme",
        selectedTheme
      );

      if (toggle) {
        const label =
          selectedTheme === "dark"
            ? "Switch to light theme"
            : "Switch to dark theme";

        toggle.setAttribute("aria-label", label);
        toggle.setAttribute("title", label);
      }

      if (icon) {
        icon.textContent =
          selectedTheme === "dark" ? "☀️" : "🌙";
      }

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
        const currentTheme =
          document.documentElement.getAttribute("data-theme") === "dark"
            ? "dark"
            : "light";

        const nextTheme =
          currentTheme === "dark" ? "light" : "dark";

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
    const clockElement = getElement(
      "live-clock",
      "current-date-time"
    );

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
    document.querySelectorAll(
      ".nav-tab, .nav-link[data-target]"
    ).forEach(button => {
      if (button.dataset.navigationInitialized) return;

      button.dataset.navigationInitialized = "true";

      button.addEventListener("click", () => {
        const target =
          button.getAttribute("data-target") ||
          button.getAttribute("data-tab");

        switchTab(target);
      });
    });

    document.querySelectorAll(
      "button[data-jump-tab], button[data-target]"
    ).forEach(button => {
      if (
        button.classList.contains("nav-tab") ||
        button.classList.contains("nav-link")
      ) {
        return;
      }

      if (button.dataset.jumpInitialized) return;

      button.dataset.jumpInitialized = "true";

      button.addEventListener("click", () => {
        const target =
          button.getAttribute("data-jump-tab") ||
          button.getAttribute("data-target");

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
      initFirebaseProfile();
      initClock();
      initTheme();
    } catch (error) {
      console.error("Application setup failed:", error);
    }

    initializeModule(
      "MetroPulse Tracker",
      window.MetroPulseTracker
    );

    initializeModule(
      "MetroPulse Planner",
      window.MetroPulsePlanner
    );

    initializeModule(
      "MetroPulse Ticketing",
      window.MetroPulseTicketing
    );

    initializeModule(
      "MetroPulse Analytics",
      window.MetroPulseAnalytics
    );

    initializeModule(
      "MetroPulse Services",
      window.MetroPulseServices
    );

    // Refresh backend and map after authentication
    window.addEventListener(
      "metropulse-authenticated",
      () => {
        connectBackend();
        refreshMap();
      }
    );

    // Also handle an already-restored Firebase session
    if (getFirebaseAuth()?.currentUser) {
      connectBackend();
    }

    console.log("MetroPulse initialization completed.");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, {
      once: true
    });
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
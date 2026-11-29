(() => {
  "use strict";

  const API_BASE_URL =
    ["localhost", "127.0.0.1"].includes(location.hostname) ||
    location.protocol === "file:"
      ? "http://localhost:5000/api"
      : "https://smart-public-transit-api.onrender.com/api";

  const REQUEST_TIMEOUT = 10000;
  const metroData = window.MetroPulseData;

  if (!metroData || !Array.isArray(metroData.STATIONS)) {
    console.error("MetroPulse: Station data is unavailable.");
    return;
  }

  const STATIONS = metroData.STATIONS;

  let initialized = false;
  let authListenerRegistered = false;
  let lastAuthUid = null;

  let safetyReports = [];
  let feedbackItems = [];
  let issueReports = [];

  const getElement = (...ids) =>
    ids.map(id => document.getElementById(id)).find(Boolean) || null;

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function showToast(message) {
    if (typeof window.MetroPulseApp?.showToast === "function") {
      window.MetroPulseApp.showToast(message);
    } else {
      console.log(message);
    }
  }

  function formatNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number.toLocaleString() : "Not available";
  }

  function formatDate(value) {
    if (!value) return "Date unavailable";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? "Date unavailable"
      : date.toLocaleString();
  }

  function getAssistanceLabel(type) {
    return ({
      general: "General Assistance",
      medical: "Medical Assistance",
      accessibility: "Accessibility Assistance",
      security: "Security Concern"
    })[type] || type || "General Assistance";
  }

  function getFirebaseUser() {
    return window.metroPulseFirebaseAuth?.currentUser || null;
  }

  async function apiRequest(endpoint, options = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      REQUEST_TIMEOUT
    );

    const originalUser =
      options.auth === false ? null : getFirebaseUser();

    try {
      const headers = { Accept: "application/json" };
      const method = options.method || "GET";

      if (options.auth !== false) {
        if (!originalUser) {
          throw new Error("Please sign in to continue.");
        }

        headers.Authorization =
          `Bearer ${await originalUser.getIdToken()}`;

        if (getFirebaseUser()?.uid !== originalUser.uid) {
          throw new Error("Your account changed. Please retry.");
        }
      }

      if (options.body !== undefined) {
        headers["Content-Type"] = "application/json";
      }

      const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        method,
        headers,
        body:
          options.body === undefined
            ? undefined
            : JSON.stringify(options.body),
        signal: controller.signal
      });

      if (
        originalUser &&
        getFirebaseUser()?.uid !== originalUser.uid
      ) {
        throw new Error("Your account changed. Please retry.");
      }

      let data;

      try {
        data = await response.json();
      } catch {
        throw new Error("The backend returned an invalid response.");
      }

      if (!response.ok || data?.success === false) {
        throw new Error(
          data?.message ||
          `Backend request failed (${response.status}).`
        );
      }

      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("Invalid backend response.");
      }

      return data;
    } catch (error) {
      if (error.name === "AbortError") {
        throw new Error("Backend request timed out. Please try again.");
      }

      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  // BUS API

  async function getBuses() {
    try {
      const data = await apiRequest("/buses");
      return Array.isArray(data.buses) ? data.buses : [];
    } catch (error) {
      console.error("Bus API error:", error);
      return [];
    }
  }

  async function searchBuses(from, to) {
    if (!from || !to) return [];

    try {
      const params = new URLSearchParams({
        from: String(from),
        to: String(to)
      });

      const data = await apiRequest(`/buses/search?${params}`);
      return Array.isArray(data.buses) ? data.buses : [];
    } catch (error) {
      console.error("Bus search error:", error);
      return [];
    }
  }

  // METRO API

  async function getMetros() {
    try {
      const data = await apiRequest("/metros");
      return Array.isArray(data.metros) ? data.metros : [];
    } catch (error) {
      console.error("Metro API error:", error);
      return [];
    }
  }

  async function searchMetros(from, to) {
    if (!from || !to) return [];

    try {
      const params = new URLSearchParams({
        from: String(from),
        to: String(to)
      });

      const data = await apiRequest(`/metros/search?${params}`);
      return Array.isArray(data.metros) ? data.metros : [];
    } catch (error) {
      console.error("Metro search error:", error);
      return [];
    }
  }

  async function checkBackendConnection() {
    try {
      const data = await apiRequest("/status", { auth: false });
      return data.success === true;
    } catch (error) {
      console.error("Backend connection error:", error);
      return false;
    }
  }

  window.MetroPulseAPI = {
    getBuses,
    getMetros,
    searchBuses,
    searchMetros,
    checkBackendConnection
  };

  // STATION DIRECTORY

  function getStationFacilities(station) {
    const facilities = [];

    if (station.wifi) facilities.push("📶 Wi-Fi");
    if (station.lockers) facilities.push("🔐 Lockers");

    if (Number(station.evBikes) > 0) {
      facilities.push(`🚲 ${formatNumber(station.evBikes)} EV bikes`);
    }

    if (Number(station.evDocks) > 0) {
      facilities.push(`🔌 ${formatNumber(station.evDocks)} EV docks`);
    }

    if (Number(station.parkingFree) > 0) {
      facilities.push(
        `🅿️ ${formatNumber(station.parkingFree)} parking spaces`
      );
    }

    return facilities;
  }

  function getStationLines(stationId) {
    if (typeof metroData.getLinesAtStation !== "function") return [];
    return metroData.getLinesAtStation(stationId) || [];
  }

  function renderStations(searchText = "", accessibleOnly = false) {
    const grid = getElement("station-directory-grid");
    if (!grid) return;

    const query = String(searchText).trim().toLowerCase();

    const filtered = STATIONS.filter(station => {
      if (!station?.id) return false;

      const searchable = [
        station.name,
        station.code,
        station.zone,
        station.id
      ].join(" ").toLowerCase();

      return (
        searchable.includes(query) &&
        (!accessibleOnly || station.accessible === true)
      );
    });

    if (!filtered.length) {
      grid.innerHTML =
        '<p class="muted">No stations found. Try another search.</p>';
      return;
    }

    grid.innerHTML = filtered.map(station => {
      const lines = getStationLines(station.id);
      const facilities = getStationFacilities(station);

      const lineLabels = lines.map(line => {
        const color = /^#[0-9a-f]{3,8}$/i.test(
          String(line.color || "")
        ) ? line.color : "#64748b";

        return `
          <span class="line-pill" style="background:${color}">
            ${escapeHTML(line.id || "Transit")} —
            ${escapeHTML(line.modeLabel || line.mode || "")}
          </span>
        `;
      }).join("");

      return `
        <article class="station-card">
          <div class="station-card-header">
            <h3>${escapeHTML(station.name || "Unknown Station")}</h3>
            <span class="badge ${
              station.accessible ? "badge-success" : "badge-warning"
            }">
              ${station.accessible ? "♿ Accessible" : "Steps Only"}
            </span>
          </div>

          <div class="station-meta">
            <span><strong>Code:</strong> ${escapeHTML(station.code || "N/A")}</span>
            <span><strong>Zone:</strong> ${escapeHTML(station.zone ?? "N/A")}</span>
          </div>

          <div class="station-line-section">
            <strong class="station-detail-heading">Connected routes</strong>
            <div class="station-services">
              ${lineLabels || '<span class="muted">No routes listed</span>'}
            </div>
          </div>

          <div class="station-facilities-section">
            <strong class="station-detail-heading">Available facilities</strong>
            <div class="amenity-pills">
              ${
                facilities.length
                  ? facilities.map(item =>
                      `<span class="amenity-pill">${escapeHTML(item)}</span>`
                    ).join("")
                  : '<span class="muted">No facility information available</span>'
              }
            </div>
          </div>

          <div class="station-extra-info">
            <span>
              <strong>Solar energy:</strong>
              ${
                Number.isFinite(Number(station.solarPct))
                  ? `${escapeHTML(station.solarPct)}%`
                  : "Not available"
              }
            </span>
            <span>
              <strong>Coordinates:</strong>
              ${
                Number.isFinite(Number(station.lat)) &&
                Number.isFinite(Number(station.lng))
                  ? `${Number(station.lat).toFixed(4)}, ${Number(station.lng).toFixed(4)}`
                  : "Not available"
              }
            </span>
          </div>

          <div class="station-card-actions">
            <button
              type="button"
              class="btn btn-secondary btn-sm station-view-btn"
              data-station-id="${escapeHTML(station.id)}"
            >View on Map</button>

            <button
              type="button"
              class="btn btn-primary btn-sm station-plan-btn"
              data-station-id="${escapeHTML(station.id)}"
            >Plan Journey from Here</button>
          </div>

          <p class="station-demo-note">
            Verify station facilities with the official transit operator.
          </p>
        </article>
      `;
    }).join("");

    grid.querySelectorAll(".station-view-btn").forEach(button => {
      button.addEventListener("click", () => {
        const tracker = window.MetroPulseTracker;

        if (typeof tracker?.focusStation === "function") {
          tracker.focusStation(button.dataset.stationId);
        } else {
          showToast("Map is not ready. Open the Live Map section first.");
        }
      });
    });

    grid.querySelectorAll(".station-plan-btn").forEach(button => {
      button.addEventListener("click", () => {
        planJourneyFromStation(button.dataset.stationId);
      });
    });
  }

  function planJourneyFromStation(stationId) {
    const station = STATIONS.find(item => item.id === stationId);
    const origin = getElement("origin-select");
    const destination = getElement("destination-select");

    if (!station || !origin || !destination) {
      showToast("Unable to open the Journey Planner.");
      return;
    }

    origin.value = stationId;

    if (destination.value === stationId) {
      destination.value =
        STATIONS.find(item => item.id !== stationId)?.id || "";
    }

    origin.dispatchEvent(new Event("change", { bubbles: true }));
    destination.dispatchEvent(new Event("change", { bubbles: true }));

    const plannerTab = document.querySelector(
      '.nav-tab[data-target="planner-section"], .nav-link[data-target="planner-section"]'
    );

    if (plannerTab) {
      plannerTab.click();
    } else {
      const planner = getElement("planner-section");

      if (planner) {
        document.querySelectorAll(".tab-panel").forEach(panel => {
          const active = panel === planner;
          panel.classList.toggle("active", active);
          panel.hidden = !active;
        });
      }
    }

    showToast(`${station.name} selected as your starting point.`);
  }

  function initStationSearch() {
    const search = getElement("station-search");
    const accessible = getElement("filter-accessible-only");

    const update = () => {
      renderStations(
        search?.value || "",
        accessible?.checked || false
      );
    };

    search?.addEventListener("input", update);
    accessible?.addEventListener("change", update);

    renderStations();
  }

  // SAFETY ASSISTANCE

  function populateSOSStations() {
    const select = getElement("sos-station");
    if (!select) return;

    select.replaceChildren();

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Select Current Station";
    select.appendChild(placeholder);

    STATIONS.forEach(station => {
      if (!station?.id || !station.name) return;

      const option = document.createElement("option");
      option.value = station.id;
      option.textContent = station.name;
      select.appendChild(option);
    });
  }

  function renderSafetyReports() {
    const log = getElement("sos-log");
    if (!log) return;

    if (!safetyReports.length) {
      log.innerHTML =
        '<p class="muted">No safety assistance reports submitted yet.</p>';
      return;
    }

    log.innerHTML = safetyReports.map(report => `
      <div class="arrival-row">
        <div>
          <strong>${escapeHTML(getAssistanceLabel(report.type))}</strong>
          <div class="muted">
            ${escapeHTML(report.station || "Unknown Station")} &bull;
            ${escapeHTML(formatDate(report.createdAt))}
          </div>
          ${report.note ? `<p>${escapeHTML(report.note)}</p>` : ""}
        </div>
        <span class="badge badge-success">
          ${escapeHTML(report.status || "received")}
        </span>
      </div>
    `).join("");
  }

  async function loadSafetyReports() {
    const requestedUid = getFirebaseUser()?.uid;

    if (!requestedUid) {
      safetyReports = [];
      renderSafetyReports();
      return;
    }

    try {
      const data = await apiRequest("/safety");

      if (getFirebaseUser()?.uid !== requestedUid) return;

      safetyReports = Array.isArray(data.reports)
        ? data.reports
        : [];

      renderSafetyReports();
    } catch (error) {
      console.error("Safety reports load error:", error);
      showToast("Unable to load cloud safety reports. Please try again.");
    }
  }

  function initSOS() {
    const form = getElement("sos-form");
    if (!form) return;

    populateSOSStations();

    form.addEventListener("submit", async event => {
      event.preventDefault();

      const stationId = getElement("sos-station")?.value || "";
      const type = getElement("sos-type")?.value || "";
      const note = String(
        getElement("sos-note")?.value || ""
      ).trim();

      const station = STATIONS.find(
        item => String(item.id) === String(stationId)
      );

      const validTypes = [
        "general",
        "accessibility",
        "medical",
        "security"
      ];

      if (!getFirebaseUser()) {
        showToast("Please sign in before submitting an assistance report.");
        return;
      }

      if (!station || !validTypes.includes(type)) {
        showToast("Select a valid station and assistance type.");
        return;
      }

      if (note.length > 500) {
        showToast("Keep the report note within 500 characters.");
        return;
      }

      const button = form.querySelector('button[type="submit"]');
      if (button) button.disabled = true;

      try {
        const data = await apiRequest("/safety", {
          method: "POST",
          body: {
            station: station.name,
            type,
            note
          }
        });

        form.reset();
        await loadSafetyReports();

        showToast(
          data.message ||
          "Safety assistance report saved successfully."
        );
      } catch (error) {
        console.error("Safety report submission error:", error);
        showToast(error.message || "Unable to submit your safety report.");
      } finally {
        if (button) button.disabled = false;
      }
    });

    renderSafetyReports();
  }

  // PASSENGER FEEDBACK

  function populateFeedbackLines() {
    const select = getElement("fb-line");
    if (!select) return;

    select.replaceChildren();

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Select a line";
    select.appendChild(placeholder);

    (metroData.LINES || []).forEach(line => {
      if (!line?.id || !line.name) return;

      const option = document.createElement("option");
      option.value = line.id;
      option.textContent =
        `${line.name} (${line.modeLabel || line.mode || "Transit"})`;

      select.appendChild(option);
    });
  }

  function renderFeedback() {
    const list = getElement("feedback-list");
    if (!list) return;

    if (!feedbackItems.length) {
      list.innerHTML =
        '<p class="muted">No passenger feedback submitted yet.</p>';
      return;
    }

    list.innerHTML = feedbackItems.map(item => `
      <div class="arrival-row">
        <div>
          <strong>${escapeHTML(item.line || "Transit")}</strong>
          <div class="muted">${escapeHTML(item.rating || "0")}/5 rating</div>
          <p>${escapeHTML(item.comment || "")}</p>
          <span class="muted">
            ${escapeHTML(formatDate(item.createdAt))}
          </span>
        </div>
        <span class="badge badge-success">Saved to account</span>
      </div>
    `).join("");
  }

  async function loadFeedback() {
    const requestedUid = getFirebaseUser()?.uid;

    if (!requestedUid) {
      feedbackItems = [];
      renderFeedback();
      return;
    }

    try {
      const data = await apiRequest("/feedback");

      if (getFirebaseUser()?.uid !== requestedUid) return;

      feedbackItems = Array.isArray(data.feedback)
        ? data.feedback
        : [];

      renderFeedback();
    } catch (error) {
      console.error("Feedback load error:", error);
      showToast("Unable to load cloud feedback. Please try again.");
    }
  }

  function initFeedback() {
    const form = getElement("feedback-form");
    const list = getElement("feedback-list");
    const select = getElement("fb-line");

    if (!form || !list || !select) return;

    populateFeedbackLines();

    form.addEventListener("submit", async event => {
      event.preventDefault();

      const selectedLine = (metroData.LINES || []).find(
        line => line.id === select.value
      );

      const line = selectedLine?.name || "";
      const rating = Number(getElement("fb-rating")?.value);
      const comment = String(
        getElement("fb-comment")?.value || ""
      ).trim();

      if (!getFirebaseUser()) {
        showToast("Please sign in before submitting feedback.");
        return;
      }

      if (
        !line ||
        !Number.isInteger(rating) ||
        rating < 1 ||
        rating > 5 ||
        !comment
      ) {
        showToast(
          "Select a line, a rating from 1 to 5, and enter feedback."
        );
        return;
      }

      if (comment.length > 1000) {
        showToast("Keep your feedback within 1000 characters.");
        return;
      }

      const button = form.querySelector('button[type="submit"]');
      if (button) button.disabled = true;

      try {
        const data = await apiRequest("/feedback", {
          method: "POST",
          body: { line, rating, comment }
        });

        form.reset();
        await loadFeedback();

        showToast(
          data.message ||
          "Passenger feedback saved successfully."
        );
      } catch (error) {
        console.error("Feedback submission error:", error);
        showToast(error.message || "Unable to submit your feedback.");
      } finally {
        if (button) button.disabled = false;
      }
    });

    renderFeedback();
  }

  // ISSUE REPORTS

  function getIssueForm() {
    return getElement("report-form");
  }

  function ensureIssueHistoryContainer() {
    let list = getElement("issue-report-history");

    if (list) return list;

    const form = getIssueForm();
    if (!form) return null;

    list = document.createElement("div");
    list.id = "issue-report-history";
    list.className = "issue-report-history";

    const heading = document.createElement("h3");
    heading.textContent = "My Issue Reports";

    list.appendChild(heading);
    form.insertAdjacentElement("afterend", list);

    return list;
  }

  function renderIssueReports() {
    const list = ensureIssueHistoryContainer();
    if (!list) return;

    if (!issueReports.length) {
      list.innerHTML = `
        <h3>My Issue Reports</h3>
        <p class="muted">No issue reports submitted yet.</p>
      `;
      return;
    }

    list.innerHTML = `
      <h3>My Issue Reports</h3>
      ${issueReports.map(report => `
        <div class="arrival-row">
          <div>
            <strong>${escapeHTML(report.category || "Transit Issue")}</strong>
            <p>${escapeHTML(report.description || "")}</p>
            ${report.station
              ? `<div class="muted">${escapeHTML(report.station)}</div>`
              : ""}
            <span class="muted">
              ${escapeHTML(formatDate(report.createdAt))}
            </span>
          </div>
          <span class="badge badge-success">
            ${escapeHTML(report.status || "Received")}
          </span>
        </div>
      `).join("")}
    `;
  }

  async function loadIssueReports() {
    const requestedUid = getFirebaseUser()?.uid;

    if (!requestedUid) {
      issueReports = [];
      renderIssueReports();
      return;
    }

    try {
      const data = await apiRequest("/issues");

      if (getFirebaseUser()?.uid !== requestedUid) return;

      issueReports = Array.isArray(data.issues)
        ? data.issues
        : [];

      renderIssueReports();
    } catch (error) {
      console.error("Issue reports load error:", error);
      showToast("Unable to load your issue reports.");
    }
  }

  function initIssueReports() {
    const form = getIssueForm();
    if (!form) return;

    ensureIssueHistoryContainer();

    form.addEventListener("submit", async event => {
      event.preventDefault();

      if (!getFirebaseUser()) {
        showToast("Please sign in before reporting an issue.");
        return;
      }

      // These IDs and values match the supplied index.html.
      const category =
        getElement("report-type")?.value || "";

      const description = String(
        getElement("report-description")?.value || ""
      ).trim();

      const validCategories = [
        "delay",
        "crowding",
        "cleanliness",
        "accessibility",
        "other"
      ];

      if (!validCategories.includes(category)) {
        showToast("Select a valid issue category.");
        return;
      }

      if (description.length < 5 || description.length > 1000) {
        showToast(
          "Issue description must contain 5 to 1000 characters."
        );
        return;
      }

      const button = form.querySelector('button[type="submit"]');
      if (button) button.disabled = true;

      try {
        const data = await apiRequest("/issues", {
          method: "POST",
          body: {
            category,
            description,
            station: ""
          }
        });

        form.reset();
        await loadIssueReports();

        showToast(
          data.message ||
          "Your issue report has been saved to your account."
        );
      } catch (error) {
        console.error("Issue report submission failed:", error);
        showToast(
          error.message || "Unable to submit your issue report."
        );
      } finally {
        if (button) button.disabled = false;
      }
    });

    renderIssueReports();
  }

  // FIREBASE AUTHENTICATION STATE

  function initAuthListener() {
    const auth = window.metroPulseFirebaseAuth;

    if (
      !auth ||
      authListenerRegistered ||
      typeof auth.onAuthStateChanged !== "function"
    ) {
      return;
    }

    authListenerRegistered = true;

    auth.onAuthStateChanged(user => {
      const uid = user?.uid || null;

      if (uid === lastAuthUid) return;

      lastAuthUid = uid;

      if (user) {
        safetyReports = [];
        feedbackItems = [];
        issueReports = [];

        renderSafetyReports();
        renderFeedback();
        renderIssueReports();

        loadSafetyReports();
        loadFeedback();
        loadIssueReports();
      } else {
        safetyReports = [];
        feedbackItems = [];
        issueReports = [];

        renderSafetyReports();
        renderFeedback();
        renderIssueReports();
      }
    }, error => {
      console.error("Firebase auth state error:", error);
    });
  }

  // INITIALIZATION

  function init() {
    if (initialized) return;

    initialized = true;

    initStationSearch();
    initSOS();
    initFeedback();
    initIssueReports();
    initAuthListener();

    console.log("MetroPulse Services initialized.");
  }

  window.MetroPulseServices = {
    init,
    renderStations,
    populateSOSStations,
    planJourneyFromStation,
    loadSafetyReports,
    loadFeedback,
    loadIssueReports
  };

  console.log("MetroPulse API service loaded.");
})();
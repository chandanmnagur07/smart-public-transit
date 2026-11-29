
/**
 * MetroPulse — Backend API, Stations & Safety Services
 *
 * Station facilities, SOS reports and passenger feedback
 * are demonstration data and are not official live services.
 *
 * SOS reports are stored locally and do not contact
 * emergency services.
 */

(() => {
  "use strict";

  // Production backend hosted on Render.
  const API_BASE_URL =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1" ||
    window.location.protocol === "file:"
      ? "http://localhost:5000/api"
      : "https://smart-public-transit-api.onrender.com/api";

  const REQUEST_TIMEOUT = 5000;

  const SOS_KEY = "metropulse_sos_v1";
  const FEEDBACK_KEY = "metropulse_feedback_v1";

  const metroData = window.MetroPulseData;

  if (!metroData || !Array.isArray(metroData.STATIONS)) {
    console.error("MetroPulse: Station data is unavailable.");
    return;
  }

  const STATIONS = metroData.STATIONS;
  let initialized = false;

  // ---------------------------------------
  // SAFE DISPLAY HELPERS
  // ---------------------------------------

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function getElement(id) {
    return document.getElementById(id);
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
    return Number.isFinite(number)
      ? number.toLocaleString()
      : "Not available";
  }

  // ---------------------------------------
  // BROWSER STORAGE
  // ---------------------------------------

  function loadReports(key) {
    try {
      const stored = localStorage.getItem(key);
      if (!stored) return [];

      const parsed = JSON.parse(stored);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      console.error("MetroPulse Storage Read Error:", error);
      return [];
    }
  }

  function saveReports(key, reports) {
    try {
      localStorage.setItem(key, JSON.stringify(reports));
      return true;
    } catch (error) {
      console.error("MetroPulse Storage Save Error:", error);
      showToast("Unable to save data. Check browser storage.");
      return false;
    }
  }

  function cleanStoredReports(reports) {
    if (!Array.isArray(reports)) return [];

    return reports
      .filter(item => item && typeof item === "object")
      .slice(0, 50);
  }

  // ---------------------------------------
  // BACKEND API
  // ---------------------------------------

  async function apiRequest(endpoint) {
    const controller = new AbortController();

    const timeout = setTimeout(
      () => controller.abort(),
      REQUEST_TIMEOUT
    );

    try {
      const user = window.metroPulseFirebaseAuth?.currentUser;
      if (!user) throw new Error("Please sign in to continue.");

      const token = await user.getIdToken();

      const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`
        },
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error(`API request failed: ${response.status}`);
      }

      const data = await response.json();

      if (!data || typeof data !== "object") {
        throw new Error("Invalid API response.");
      }

      return data;
    } catch (error) {
      if (error.name === "AbortError") {
        throw new Error("Backend request timed out.");
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function getBuses() {
    try {
      const data = await apiRequest("/buses");
      return Array.isArray(data.buses) ? data.buses : [];
    } catch (error) {
      console.error("MetroPulse Bus API Error:", error);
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

      const data = await apiRequest(
        `/buses/search?${params.toString()}`
      );

      return Array.isArray(data.buses) ? data.buses : [];
    } catch (error) {
      console.error("MetroPulse Bus Search Error:", error);
      return [];
    }
  }

  async function getMetros() {
    try {
      const data = await apiRequest("/metros");
      return Array.isArray(data.metros) ? data.metros : [];
    } catch (error) {
      console.error("MetroPulse Metro API Error:", error);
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

      const data = await apiRequest(
        `/metros/search?${params.toString()}`
      );

      return Array.isArray(data.metros) ? data.metros : [];
    } catch (error) {
      console.error("MetroPulse Metro Search Error:", error);
      return [];
    }
  }

  async function checkBackendConnection() {
    try {
      const data = await apiRequest("/status");
      return data.success === true;
    } catch (error) {
      console.error("MetroPulse Backend Connection Error:", error);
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

  // ---------------------------------------
  // STATION FACILITIES
  // ---------------------------------------

  function getStationFacilities(station) {
    const facilities = [];

    if (station.wifi) {
      facilities.push("📶 Wi-Fi");
    }

    if (station.lockers) {
      facilities.push("🔐 Lockers");
    }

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
    if (typeof metroData.getLinesAtStation !== "function") {
      return [];
    }

    return metroData.getLinesAtStation(stationId) || [];
  }

  // ---------------------------------------
  // STATION DIRECTORY
  // ---------------------------------------

  function renderStations(searchText = "", accessibleOnly = false) {
    const grid = getElement("station-directory-grid");
    if (!grid) return;

    const query = String(searchText || "").trim().toLowerCase();

    const filtered = STATIONS.filter(station => {
      if (!station || !station.id) return false;

      const searchable = [
        station.name,
        station.code,
        station.zone,
        station.id
      ].join(" ").toLowerCase();

      const matchesSearch = searchable.includes(query);
      const matchesAccessibility =
        !accessibleOnly || station.accessible === true;

      return matchesSearch && matchesAccessibility;
    });

    if (!filtered.length) {
      grid.innerHTML = `
        <p class="muted">
          No stations found. Try another search.
        </p>
      `;
      return;
    }

    grid.innerHTML = filtered.map(station => {
      const lines = getStationLines(station.id);

      const lineLabels = lines.map(line => {
        const color = /^#[0-9a-f]{3,8}$/i.test(
          String(line.color || "")
        ) ? line.color : "#64748b";

        return `
          <span class="line-pill"
                style="background:${color}">
            ${escapeHTML(line.id || "Transit")}
            — ${escapeHTML(line.modeLabel || line.mode || "")}
          </span>
        `;
      }).join("");

      const facilities = getStationFacilities(station);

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
            <span>
              <strong>Code:</strong>
              ${escapeHTML(station.code || "N/A")}
            </span>

            <span>
              <strong>Zone:</strong>
              ${escapeHTML(station.zone ?? "N/A")}
            </span>
          </div>

          <div class="station-line-section">
            <strong class="station-detail-heading">Connected routes</strong>

            <div class="station-services">
              ${
                lineLabels ||
                '<span class="muted">No routes listed</span>'
              }
            </div>
          </div>

          <div class="station-facilities-section">
            <strong class="station-detail-heading">Available facilities</strong>

            <div class="amenity-pills">
              ${
                facilities.length
                  ? facilities.map(item => `
                      <span class="amenity-pill">
                        ${escapeHTML(item)}
                      </span>
                    `).join("")
                  : '<span class="muted">No facility information available</span>'
              }
            </div>
          </div>

          <div class="station-extra-info">
            <span>
              <strong>Solar energy:</strong>
              ${Number.isFinite(Number(station.solarPct))
                ? `${escapeHTML(station.solarPct)}%`
                : "Not available"}
            </span>

            <span>
              <strong>Coordinates:</strong>
              ${
                Number.isFinite(Number(station.lat)) &&
                Number.isFinite(Number(station.lng))
                  ? `${escapeHTML(Number(station.lat).toFixed(4))},
                     ${escapeHTML(Number(station.lng).toFixed(4))}`
                  : "Not available"
              }
            </span>
          </div>

          <div class="station-card-actions">

            <button
              type="button"
              class="btn btn-secondary btn-sm station-view-btn"
              data-station-id="${escapeHTML(station.id)}">
              View on Map
            </button>

            <button
              type="button"
              class="btn btn-primary btn-sm station-plan-btn"
              data-station-id="${escapeHTML(station.id)}">
              Plan Journey from Here
            </button>

          </div>

          <p class="station-demo-note">
            Demonstration station information — verify facilities
            with the official transit operator.
          </p>

        </article>
      `;
    }).join("");

    grid.querySelectorAll(".station-view-btn").forEach(button => {
      button.addEventListener("click", () => {
        const stationId = button.dataset.stationId;
        const tracker = window.MetroPulseTracker;

        if (typeof tracker?.focusStation === "function") {
          tracker.focusStation(stationId);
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

  // ---------------------------------------
  // CONNECT STATION DIRECTORY TO PLANNER
  // ---------------------------------------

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
      const alternative = STATIONS.find(item => item.id !== stationId);
      destination.value = alternative ? alternative.id : "";
    }

    origin.dispatchEvent(new Event("change", { bubbles: true }));
    destination.dispatchEvent(new Event("change", { bubbles: true }));

    const plannerTab = document.querySelector(
      '.nav-tab[data-target="planner-section"], ' +
      '.nav-link[data-target="planner-section"]'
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

  // ---------------------------------------
  // STATION SEARCH AND FILTER
  // ---------------------------------------

  function initStationSearch() {
    const search = getElement("station-search");
    const accessible = getElement("filter-accessible-only");

    function update() {
      renderStations(
        search?.value || "",
        accessible?.checked || false
      );
    }

    search?.addEventListener("input", update);
    accessible?.addEventListener("change", update);

    renderStations();
  }

  // ---------------------------------------
  // SOS STATION DROPDOWN
  // ---------------------------------------

  function populateSOSStations() {
    const stationSelect = getElement("sos-station");
    if (!stationSelect) return;

    stationSelect.innerHTML = "";

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Select Current Station";

    stationSelect.appendChild(placeholder);

    STATIONS.forEach(station => {
      if (!station?.id || !station?.name) return;

      const option = document.createElement("option");
      option.value = station.id;
      option.textContent = station.name;

      stationSelect.appendChild(option);
    });
  }

  // ---------------------------------------
  // DEMO SOS REPORTS
  // ---------------------------------------

  function initSOS() {
    const form = getElement("sos-form");
    const log = getElement("sos-log");

    if (!form || !log) return;

    populateSOSStations();

    let reports = cleanStoredReports(loadReports(SOS_KEY));

    function renderReports() {
      if (!reports.length) {
        log.innerHTML = `
          <p class="muted">No demo safety reports submitted.</p>
        `;
        return;
      }

      log.innerHTML = reports.map(report => `
        <div class="arrival-row">
          <div>
            <strong>${escapeHTML(report.type || "General")}</strong>
            <div class="muted">
              ${escapeHTML(report.station || "Unknown Station")}
              &bull; ${escapeHTML(report.time || "")}
            </div>
            ${
              report.note
                ? `<p>${escapeHTML(report.note)}</p>`
                : ""
            }
          </div>

          <span class="badge badge-warning">Demo Report</span>
        </div>
      `).join("");
    }

    form.addEventListener("submit", event => {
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
        "accessibility",
        "medical",
        "security",
        "lost_item"
      ];

      if (!station || !validTypes.includes(type)) {
        showToast("Please select a valid station and assistance type.");
        return;
      }

      if (note.length > 500) {
        showToast("Please keep the report note within 500 characters.");
        return;
      }

      const newReport = {
        station: station.name,
        type,
        note,
        time: new Date().toLocaleString()
      };

      reports.unshift(newReport);
      reports = reports.slice(0, 50);

      if (!saveReports(SOS_KEY, reports)) {
        reports.shift();
        return;
      }

      renderReports();
      form.reset();

      showToast(
        "Demo report saved locally. No emergency services contacted."
      );
    });

    renderReports();
  }

  // ---------------------------------------
  // DEMO PASSENGER FEEDBACK
  // ---------------------------------------

  function initFeedback() {
    const form = getElement("feedback-form");
    const list = getElement("feedback-list");
    const lineSelect = getElement("fb-line");

    if (!form || !list || !lineSelect) return;

    // Populate dropdown from the existing data.js transport lines.
    const lines = Array.isArray(metroData.LINES)
      ? metroData.LINES
      : [];

    lineSelect.innerHTML = '<option value="">Select a line</option>';

    lines.forEach(line => {
      if (!line || !line.id || !line.name) return;

      const option = document.createElement("option");
      option.value = line.id;
      option.textContent =
        `${line.name} (${line.modeLabel || line.mode || "Transit"})`;

      lineSelect.appendChild(option);
    });

    let feedbackItems = cleanStoredReports(
      loadReports(FEEDBACK_KEY)
    );

    function renderFeedback() {
      if (!feedbackItems.length) {
        list.innerHTML = `
          <p class="muted">No feedback submitted yet.</p>
        `;
        return;
      }

      list.innerHTML = feedbackItems.map(item => `
        <div class="arrival-row">
          <div>
            <strong>${escapeHTML(item.line || "Transit")}</strong>

            <div class="muted">
              ${escapeHTML(item.rating || "0")}/5 rating
            </div>

            <p>${escapeHTML(item.comment || "")}</p>

            <span class="muted">
              ${escapeHTML(item.time || "")}
            </span>
          </div>

          <span class="badge badge-info">Feedback</span>
        </div>
      `).join("");
    }

    form.addEventListener("submit", event => {
      event.preventDefault();

      const selectedLineId = lineSelect.value;

      const selectedLine = lines.find(
        line => line.id === selectedLineId
      );

      const line = selectedLine ? selectedLine.name : "";

      const rating = getElement("fb-rating")?.value || "";

      const comment = String(
        getElement("fb-comment")?.value || ""
      ).trim();

      const numericRating = Number(rating);

      if (
        !line ||
        !Number.isInteger(numericRating) ||
        numericRating < 1 ||
        numericRating > 5 ||
        !comment
      ) {
        showToast(
          "Please select a transit line, a rating from 1 to 5, and enter feedback."
        );
        return;
      }

      if (comment.length > 1000) {
        showToast("Please keep your feedback within 1000 characters.");
        return;
      }

      const newFeedback = {
        line,
        rating: numericRating,
        comment,
        time: new Date().toLocaleString()
      };

      feedbackItems.unshift(newFeedback);
      feedbackItems = feedbackItems.slice(0, 50);

      if (!saveReports(FEEDBACK_KEY, feedbackItems)) {
        feedbackItems.shift();
        return;
      }

      renderFeedback();
      form.reset();

      showToast("Demo feedback saved successfully.");
    });

    renderFeedback();
  }

  // ---------------------------------------
  // INITIALIZATION
  // ---------------------------------------

  function init() {
    if (initialized) return;

    initialized = true;

    initStationSearch();
    initSOS();
    initFeedback();

    console.log("MetroPulse Services Initialized Successfully.");
  }

  // ---------------------------------------
  // PUBLIC API
  // ---------------------------------------

  window.MetroPulseServices = {
    init,
    renderStations,
    populateSOSStations,
    planJourneyFromStation
  };

  console.log("MetroPulse API Service Loaded Successfully.");

})();

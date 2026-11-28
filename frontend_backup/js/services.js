
/**
 * MetroPulse — Backend API, Stations & Safety Services
 *
 * Backend data, SOS reports and passenger feedback
 * are demonstration functionality.
 *
 * SOS reports are stored locally and do not contact
 * emergency services.
 */

(() => {
  "use strict";

  // ---------------------------------------
  // CONFIGURATION
  // ---------------------------------------

  const API_BASE_URL = "http://localhost:5000/api";
  const REQUEST_TIMEOUT = 5000;

  const SOS_KEY = "metropulse_sos_v1";
  const FEEDBACK_KEY = "metropulse_feedback_v1";

  const metroData = window.MetroPulseData;

  if (!metroData || !Array.isArray(metroData.STATIONS)) {
    console.error(
      "MetroPulse Error: Station data is unavailable. Check data.js loading order."
    );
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

  function showToast(message) {
    if (
      window.MetroPulseApp &&
      typeof window.MetroPulseApp.showToast === "function"
    ) {
      window.MetroPulseApp.showToast(message);
    } else {
      console.log(message);
    }
  }

  function getElement(id) {
    return document.getElementById(id);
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

      showToast(
        "Unable to save data. Check your browser storage."
      );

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

    const timeout = setTimeout(() => {
      controller.abort();
    }, REQUEST_TIMEOUT);

    try {
      const response = await fetch(
        `${API_BASE_URL}${endpoint}`,
        {
          method: "GET",
          headers: {
            Accept: "application/json"
          },
          signal: controller.signal
        }
      );

      if (!response.ok) {
        throw new Error(
          `API request failed with status ${response.status}`
        );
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

  // ---------------------------------------
  // BUS API
  // ---------------------------------------

  async function getBuses() {
    try {
      const data = await apiRequest("/buses");

      return Array.isArray(data.buses)
        ? data.buses
        : [];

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

      return Array.isArray(data.buses)
        ? data.buses
        : [];

    } catch (error) {
      console.error("MetroPulse Bus Search Error:", error);
      return [];
    }
  }

  // ---------------------------------------
  // METRO API
  // ---------------------------------------

  async function getMetros() {
    try {
      const data = await apiRequest("/metros");

      return Array.isArray(data.metros)
        ? data.metros
        : [];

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

      return Array.isArray(data.metros)
        ? data.metros
        : [];

    } catch (error) {
      console.error("MetroPulse Metro Search Error:", error);
      return [];
    }
  }

  // ---------------------------------------
  // BACKEND CONNECTION
  // ---------------------------------------

  async function checkBackendConnection() {
    try {
      const data = await apiRequest("/status");

      return data.success === true;

    } catch (error) {
      console.error(
        "MetroPulse Backend Connection Error:",
        error
      );

      return false;
    }
  }

  // Public backend API.
  window.MetroPulseAPI = {
    getBuses,
    getMetros,
    searchBuses,
    searchMetros,
    checkBackendConnection
  };

  // ---------------------------------------
  // STATION DIRECTORY
  // ---------------------------------------

  function renderStations(searchText = "", accessibleOnly = false) {
    const grid = getElement("station-directory-grid");

    if (!grid) return;

    const query = String(searchText || "")
      .trim()
      .toLowerCase();

    const filtered = STATIONS.filter(station => {
      if (!station || !station.id) return false;

      const name = String(station.name || "").toLowerCase();
      const zone = String(station.zone || "").toLowerCase();
      const code = String(station.code || "").toLowerCase();

      const matchesSearch =
        name.includes(query) ||
        zone.includes(query) ||
        code.includes(query);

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
      const services =
        typeof metroData.getLinesAtStation === "function"
          ? metroData.getLinesAtStation(station.id) || []
          : [];

      const labels = services.map(line => {
        if (!line) return "";

        const color = /^#[0-9a-f]{3,8}$/i.test(
          String(line.color || "")
        )
          ? line.color
          : "#64748b";

        return `
          <span
            class="line-pill"
            style="background:${color}"
          >
            ${escapeHTML(line.id || "Transit")}
          </span>
        `;
      }).join("");

      return `
        <article class="station-card">

          <div class="station-card-header">

            <h3>
              ${escapeHTML(station.name || "Unknown Station")}
            </h3>

            <span class="badge ${
              station.accessible
                ? "badge-success"
                : "badge-warning"
            }">
              ${
                station.accessible
                  ? "♿ Accessible"
                  : "Steps Only"
              }
            </span>

          </div>

          <p class="muted">
            Station Code:
            ${escapeHTML(station.code || "N/A")}
          </p>

          <p class="muted">
            Zone:
            ${escapeHTML(station.zone || "N/A")}
          </p>

          <div class="station-services">
            ${
              labels ||
              '<span class="muted">No services listed</span>'
            }
          </div>

          <button
            type="button"
            class="btn btn-secondary btn-sm station-view-btn"
            data-station-id="${escapeHTML(station.id)}"
          >
            View on Map
          </button>

        </article>
      `;
    }).join("");

    grid.querySelectorAll(".station-view-btn").forEach(button => {
      button.addEventListener("click", () => {
        const stationId = button.dataset.stationId;

        const tracker = window.MetroPulseTracker;

        if (
          tracker &&
          typeof tracker.focusStation === "function"
        ) {
          tracker.focusStation(stationId);
        } else {
          showToast(
            "Map is not ready. Open the Live Map section first."
          );
        }
      });
    });
  }

  function initStationSearch() {
    const search = getElement("station-search");

    const accessible = getElement(
      "filter-accessible-only"
    );

    function update() {
      renderStations(
        search ? search.value : "",
        accessible ? accessible.checked : false
      );
    }

    if (search) {
      search.addEventListener("input", update);
    }

    if (accessible) {
      accessible.addEventListener("change", update);
    }

    renderStations();
  }

  // ---------------------------------------
  // SOS STATION DROPDOWN
  // ---------------------------------------

  function populateSOSStations() {
    const stationSelect = getElement("sos-station");

    if (!stationSelect) {
      console.error(
        "MetroPulse SOS Error: Element #sos-station was not found."
      );

      return;
    }

    stationSelect.innerHTML = "";

    const placeholder = document.createElement("option");

    placeholder.value = "";
    placeholder.textContent = "Select Current Station";

    stationSelect.appendChild(placeholder);

    STATIONS.forEach(station => {
      if (!station || !station.id || !station.name) return;

      const option = document.createElement("option");

      option.value = String(station.id);
      option.textContent = String(station.name);

      stationSelect.appendChild(option);
    });

    console.log(
      `MetroPulse: ${stationSelect.options.length - 1} SOS stations loaded.`
    );
  }

  // ---------------------------------------
  // DEMO SOS REPORTS
  // ---------------------------------------

  function initSOS() {
    const form = getElement("sos-form");
    const log = getElement("sos-log");

    if (!form || !log) {
      console.warn(
        "MetroPulse: SOS form or report display is unavailable."
      );

      return;
    }

    populateSOSStations();

    let reports = cleanStoredReports(
      loadReports(SOS_KEY)
    );

    function renderReports() {
      if (!reports.length) {
        log.innerHTML = `
          <p class="muted">
            No demo safety reports submitted.
          </p>
        `;

        return;
      }

      log.innerHTML = reports.map(report => `
        <div class="arrival-row">

          <div>

            <strong>
              ${escapeHTML(report.type || "General")}
            </strong>

            <div class="muted">
              ${escapeHTML(report.station || "Unknown Station")}
              &bull;
              ${escapeHTML(report.time || "")}
            </div>

            ${
              report.note
                ? `<p>${escapeHTML(report.note)}</p>`
                : ""
            }

          </div>

          <span class="badge badge-warning">
            Demo Report
          </span>

        </div>
      `).join("");
    }

    form.addEventListener("submit", event => {
      event.preventDefault();

      const stationSelect = getElement("sos-station");
      const typeSelect = getElement("sos-type");
      const noteInput = getElement("sos-note");

      const stationId = stationSelect?.value || "";
      const type = typeSelect?.value || "";

      const note = String(
        noteInput?.value || ""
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
        showToast(
          "Please select a valid station and assistance type."
        );

        return;
      }

      if (note.length > 500) {
        showToast(
          "Please keep the report note within 500 characters."
        );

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
        "Demo report saved locally. No emergency services have been contacted."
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

    if (!form || !list) {
      console.warn(
        "MetroPulse: Feedback form or display is unavailable."
      );

      return;
    }

    let feedbackItems = cleanStoredReports(
      loadReports(FEEDBACK_KEY)
    );

    function renderFeedback() {
      if (!feedbackItems.length) {
        list.innerHTML = `
          <p class="muted">
            No feedback submitted yet.
          </p>
        `;

        return;
      }

      list.innerHTML = feedbackItems.map(item => `
        <div class="arrival-row">

          <div>

            <strong>
              ${escapeHTML(item.line || "Transit")}
            </strong>

            <div class="muted">
              ${escapeHTML(item.rating || "0")}/5 rating
            </div>

            <p>
              ${escapeHTML(item.comment || "")}
            </p>

            <span class="muted">
              ${escapeHTML(item.time || "")}
            </span>

          </div>

          <span class="badge badge-info">
            Feedback
          </span>

        </div>
      `).join("");
    }

    form.addEventListener("submit", event => {
      event.preventDefault();

      const line = getElement("fb-line")?.value || "";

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
        showToast(
          "Please keep your feedback within 1000 characters."
        );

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

      showToast(
        "Demo feedback saved successfully."
      );
    });

    renderFeedback();
  }

  // ---------------------------------------
  // INITIALIZATION
  // ---------------------------------------

  function init() {
    if (initialized) {
      return;
    }

    initialized = true;

    initStationSearch();
    initSOS();
    initFeedback();

    console.log(
      "MetroPulse Services Initialized Successfully."
    );
  }

  // ---------------------------------------
  // PUBLIC API
  // ---------------------------------------

  window.MetroPulseServices = {
    init,
    renderStations,
    populateSOSStations
  };

  console.log(
    "MetroPulse API Service Loaded Successfully."
  );

})();


/**
 * MetroPulse — FR2: Search City Buses and Metro
 * Searches shared route and station data.
 * All transit routes and station information are demonstration data.
 */

(() => {
  "use strict";

  const data = window.MetroPulseData;

  if (
    !data ||
    !Array.isArray(data.LINES) ||
    !Array.isArray(data.STATIONS)
  ) {
    console.error("FR2: MetroPulse route data is unavailable.");
    return;
  }

  const searchInput = document.getElementById("transit-search-input");
  const modeFilter = document.getElementById("transit-mode-filter");
  const resultsContainer = document.getElementById("transit-search-results");
  const countElement = document.getElementById("transit-search-count");
  const clearButton = document.getElementById("transit-search-clear");

  if (!searchInput || !modeFilter || !resultsContainer) {
    console.error("FR2: Search interface elements are missing.");
    return;
  }

  // Normalize text for reliable, case-insensitive searching.
  function normalize(value) {
    return String(value ?? "")
      .normalize("NFKC")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
  }

  // Safely display text inside HTML.
  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]);
  }

  // Directly find a station in the shared station array.
  function getStationName(stationId) {
    const station = data.STATIONS.find(
      item => normalize(item.id) === normalize(stationId)
    );

    return station ? station.name : stationId;
  }

  // Get all station names belonging to a route.
  function getRouteStations(line) {
    return line.stations.map(getStationName);
  }

  // Check route ID, route name, mode and station names.
  function matchesSearch(line, query) {
    if (!query) return true;

    const searchableValues = [
      line.id,
      line.name,
      line.mode,
      line.modeLabel,
      ...getRouteStations(line)
    ];

    return searchableValues.some(value =>
      normalize(value).includes(query)
    );
  }

  // Find matching bus and metro routes.
  function getMatchingRoutes() {
    const query = normalize(searchInput.value);
    const selectedMode = modeFilter.value;

    return data.LINES.filter(line => {
      if (!line || !Array.isArray(line.stations)) {
        return false;
      }

      if (!["bus", "metro"].includes(line.mode)) {
        return false;
      }

      const matchesMode =
        selectedMode === "all" || line.mode === selectedMode;

      return matchesMode && matchesSearch(line, query);
    });
  }

  // Transfer selected route endpoints to the journey planner.
  function useRouteInPlanner(from, to) {
    const origin = document.getElementById("origin-select");
    const destination = document.getElementById("destination-select");
    const planner = document.getElementById("planner-section");

    if (!origin || !destination) {
      console.error("FR2: Journey planner fields are unavailable.");
      return;
    }

    origin.value = from;
    destination.value = to;

    origin.dispatchEvent(new Event("change", { bubbles: true }));
    destination.dispatchEvent(new Event("change", { bubbles: true }));

    planner?.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }

  // Display search results.
  function renderResults() {
    const routes = getMatchingRoutes();

    if (countElement) {
      countElement.textContent =
        `${routes.length} route${routes.length === 1 ? "" : "s"} found`;
    }

    if (routes.length === 0) {
      resultsContainer.innerHTML = `
        <div class="empty-state">
          <h3>No matching routes found</h3>
          <p>
            Try a route ID, route name or station name.
          </p>
        </div>
      `;
      return;
    }

    resultsContainer.innerHTML = routes.map(line => {
      const stations = getRouteStations(line);
      const isBus = line.mode === "bus";
      const modeLabel = isBus ? "City Bus" : "Metro";
      const modeColor = isBus ? "#d97706" : "#7c3aed";

      return `
        <article class="card transit-search-result"
          style="margin-top:12px;border-left:4px solid ${modeColor}">

          <div style="display:flex;justify-content:space-between;
            align-items:center;gap:12px;flex-wrap:wrap">

            <div>
              <h3>${escapeHTML(line.name)}</h3>
              <p class="muted">${escapeHTML(line.id)}</p>
            </div>

            <span class="badge badge-info">
              ${modeLabel}
            </span>
          </div>

          <p>
            <strong>Stations:</strong>
            ${escapeHTML(stations.join(" → "))}
          </p>

          <p class="muted">
            ${stations.length} stations in this demonstration route.
          </p>

          <button
            type="button"
            class="btn btn-secondary btn-sm use-search-route"
            data-from="${escapeHTML(line.stations[0])}"
            data-to="${escapeHTML(line.stations[line.stations.length - 1])}">
            Use in Journey Planner
          </button>

        </article>
      `;
    }).join("");

    resultsContainer
      .querySelectorAll(".use-search-route")
      .forEach(button => {
        button.addEventListener("click", () => {
          useRouteInPlanner(
            button.dataset.from,
            button.dataset.to
          );
        });
      });
  }

  function clearSearch() {
    searchInput.value = "";
    modeFilter.value = "all";
    renderResults();
    searchInput.focus();
  }

  searchInput.addEventListener("input", renderResults);
  modeFilter.addEventListener("change", renderResults);
  clearButton?.addEventListener("click", clearSearch);

  renderResults();

  console.log("MetroPulse FR2: Transit Search initialized.");
})();

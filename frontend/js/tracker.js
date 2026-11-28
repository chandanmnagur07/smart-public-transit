
/**
 * MetroPulse — Bengaluru Smart Public Transit Map
 * OpenStreetMap + Leaflet.
 * Transit movement and arrival data are simulated.
 */
window.MetroPulseTracker = (() => {
  const DATA = window.MetroPulseData;

  if (!DATA) {
    console.error("MetroPulseData is missing. Load data.js first.");
    return {
      init() {},
      refresh() {},
      getMap() { return null; },
      selectStation() {},
      selectVehicle() {},
      focusStation() {}
    };
  }

  const {
    STATIONS = [],
    LINES = [],
    state,
    getStation,
    getLine,
    getLinesAtStation
  } = DATA;

  let map = null;
  let animFrameId = null;
  let lastTimestamp = null;
  let uiRefreshTimer = 0;
  let initialized = false;
  let rushActive = false;
  let resizeTimer = null;
  let focusTimer = null;
  let focusFrame = null;
  let focusRequest = 0;

  const stationMarkers = new Map();
  const vehicleMarkers = new Map();
  const routeLayers = new Map();
  const originalOccupancy = new Map();

  let selectedStationMarker = null;

  const STATION_FOCUS_ZOOM = 17;

  state.vehicles = Array.isArray(state.vehicles) ? state.vehicles : [];
  state.alerts = Array.isArray(state.alerts) ? state.alerts : [];
  state.simPaused = Boolean(state.simPaused);

  state.simSpeed =
    Number.isFinite(Number(state.simSpeed)) && Number(state.simSpeed) > 0
      ? Number(state.simSpeed)
      : 1;

  state.activeModeFilter = state.activeModeFilter || "all";

  if (!getStation(state.selectedStationId) && STATIONS.length) {
    state.selectedStationId = STATIONS[0].id;
  }

  state.vehicles.forEach(vehicle => {
    vehicle.segmentIndex = Number.isFinite(Number(vehicle.segmentIndex))
      ? Number(vehicle.segmentIndex)
      : 0;

    vehicle.progress = Number.isFinite(Number(vehicle.progress))
      ? Number(vehicle.progress)
      : 0;

    vehicle.direction = Number(vehicle.direction) === -1 ? -1 : 1;

    vehicle.speedKmh = Number.isFinite(Number(vehicle.speedKmh))
      ? Number(vehicle.speedKmh)
      : 30;

    vehicle.occupancy = Number.isFinite(Number(vehicle.occupancy))
      ? Number(vehicle.occupancy)
      : 40;

    vehicle.capacity =
      Number.isFinite(Number(vehicle.capacity)) && Number(vehicle.capacity) > 0
        ? Number(vehicle.capacity)
        : 60;

    vehicle.delayMin = Number.isFinite(Number(vehicle.delayMin))
      ? Math.max(0, Number(vehicle.delayMin))
      : 0;
  });

  const el = id => document.getElementById(id);

  const escapeHTML = value =>
    String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]);

  const safeColor = (value, fallback = "#64748b") =>
    /^#[0-9a-fA-F]{3,8}$/.test(String(value || ""))
      ? value
      : fallback;

  const getLineMode = line => {
    const mode = String(line?.mode || "").toLowerCase();

    return mode.includes("metro")
      ? "metro"
      : mode.includes("bus")
        ? "bus"
        : mode;
  };

  const getCrowdColor = pct =>
    Number(pct) >= 80
      ? "#fb7185"
      : Number(pct) >= 60
        ? "#fbbf24"
        : "#34d399";

  const showToast = message =>
    window.MetroPulseApp?.showToast?.(message);

  function getCoordinates(stationId) {
    const station = getStation(stationId);

    if (!station) return null;

    const lat = Number(station.lat);
    const lng = Number(station.lng);

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return null;
    }

    return { lat, lng };
  }

  /*
   * Collect valid station coordinates.
   * This keeps the map fitted to the actual transit network.
   */
  function getStationBoundsPoints() {
    return STATIONS
      .map(station => getCoordinates(station.id))
      .filter(Boolean)
      .map(point => [point.lat, point.lng]);
  }

  /*
   * IMPORTANT MAP ALIGNMENT FIX
   *
   * Leaflet must calculate its dimensions after the map container
   * has finished rendering. We therefore invalidate its size first
   * and fit the station bounds afterwards.
   *
   * This avoids fitting the map using an incomplete or stale layout.
   */
  function fitMapToStations() {
    if (!map) return;

    const container = el("transit-map");

    if (!container || !container.isConnected) return;

    const points = getStationBoundsPoints();

    if (!points.length) return;

    map.invalidateSize({
      pan: false,
      animate: false
    });

    map.fitBounds(points, {
      padding: [35, 35],
      maxZoom: 12,
      animate: false
    });

    console.log("MetroPulse map fitted to station coordinates.");
    console.log("Map center:", map.getCenter());
    console.log("Map zoom:", map.getZoom());
  }

  /*
   * Wait until the browser has completed layout before fitting.
   */
  function scheduleMapFit() {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        fitMapToStations();

        window.setTimeout(() => {
          fitMapToStations();
        }, 250);
      });
    });
  }

  function showMapError(message) {
    const container = el("transit-map");

    if (!container) return;

    container.innerHTML = "";

    const wrapper = document.createElement("div");

    wrapper.style.cssText =
      "min-height:350px;width:100%;display:flex;" +
      "align-items:center;justify-content:center;padding:25px;" +
      "text-align:center;color:#f8fafc;background:#102238;" +
      "border-radius:12px;box-sizing:border-box";

    const content = document.createElement("div");

    const heading = document.createElement("h3");
    heading.textContent = "Map could not load";

    const description = document.createElement("p");
    description.style.color = "#cbd5e1";
    description.textContent = message;

    const help = document.createElement("p");
    help.style.cssText = "font-size:12px;color:#94a3b8";
    help.textContent =
      "Check your internet connection and confirm that Leaflet has loaded.";

    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Retry Map";
    button.className = "btn btn-primary btn-sm";
    button.style.marginTop = "12px";
    button.addEventListener("click", retryMap);

    content.append(heading, description, help, button);
    wrapper.appendChild(content);
    container.appendChild(wrapper);
  }

  function initializeMap() {
    const container = el("transit-map");

    if (!container) {
      console.error("MetroPulse: #transit-map was not found.");
      return false;
    }

    if (!window.L) {
      showMapError(
        "Leaflet did not load. Check the Leaflet CSS and JavaScript in index.html."
      );

      console.error("MetroPulse: Leaflet is missing.");
      return false;
    }

    try {
      stopAnimation();

      if (map) {
        map.remove();
      }

      map = null;

      stationMarkers.clear();
      vehicleMarkers.clear();
      routeLayers.clear();
      selectedStationMarker = null;

      container.innerHTML = "";
      container.style.width = "100%";
      container.style.minHeight = "350px";

      map = window.L.map(container, {
        center: [12.9716, 77.5946],
        zoom: 11,
        zoomControl: true,
        scrollWheelZoom: true,
        preferCanvas: true
      });

      const tiles = window.L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
          maxZoom: 19,
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
          subdomains: "abc"
        }
      ).addTo(map);

      tiles.on("tileerror", () => {
        console.warn("Some OpenStreetMap tiles could not be loaded.");
      });

      window.L.control.scale({
        imperial: false,
        metric: true
      }).addTo(map);

      renderTransitLines();
      renderStations();
      renderVehicles();
      updateSelectedStationHighlight();

      /*
       * Do not call fitBounds immediately here.
       * The map may not have its final visible dimensions yet.
       * scheduleMapFit() handles the correct timing.
       */
      scheduleMapFit();

      console.log("MetroPulse Leaflet map initialized.");

      return true;

    } catch (error) {
      console.error("MetroPulse map initialization error:", error);

      try {
        map?.remove();
      } catch (removeError) {
        console.warn(removeError);
      }

      map = null;

      showMapError(
        "An error occurred while initializing the interactive map."
      );

      return false;
    }
  }

  function startAnimation() {
    if (!map || animFrameId) return;

    lastTimestamp = null;
    uiRefreshTimer = 0;

    animFrameId = requestAnimationFrame(animationLoop);
  }

  function stopAnimation() {
    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
    }

    animFrameId = null;
    lastTimestamp = null;
  }

  function retryMap() {
    const success = initializeMap();

    if (success) {
      startAnimation();
      renderInspector();
      renderFleetList();
      updateNetworkStatusStrip();
      showToast("Map loaded successfully.");
    }

    return success;
  }

  function getVehiclePosition(vehicle) {
    const line = getLine(vehicle.lineId);

    if (!line || !Array.isArray(line.stations) || line.stations.length < 2) {
      return null;
    }

    const maxSegment = line.stations.length - 2;

    const segmentIndex = Math.max(
      0,
      Math.min(
        maxSegment,
        Math.floor(Number(vehicle.segmentIndex) || 0)
      )
    );

    const fromId = line.stations[segmentIndex];
    const toId = line.stations[segmentIndex + 1];

    const a = getCoordinates(fromId);
    const b = getCoordinates(toId);

    if (!a || !b) return null;

    const progress = Math.max(
      0,
      Math.min(1, Number(vehicle.progress) || 0)
    );

    return {
      lat: a.lat + (b.lat - a.lat) * progress,
      lng: a.lng + (b.lng - a.lng) * progress,
      fromId,
      toId
    };
  }

  function renderTransitLines() {
    if (!map) return;

    routeLayers.clear();

    LINES.forEach(line => {
      if (!Array.isArray(line.stations)) return;

      const coordinates = line.stations
        .map(getCoordinates)
        .filter(Boolean)
        .map(point => [point.lat, point.lng]);

      if (coordinates.length < 2) return;

      const mode = getLineMode(line);
      const color = safeColor(line.color);

      const casing = window.L.polyline(coordinates, {
        color: "#0f172a",
        weight: mode === "metro" ? 9 : 7,
        opacity: 0.85,
        lineCap: "round",
        lineJoin: "round"
      }).addTo(map);

      const route = window.L.polyline(coordinates, {
        color,
        weight: mode === "metro" ? 5 : 4,
        opacity: 0.95,
        dashArray: mode === "bus" ? "9 8" : null,
        lineCap: "round",
        lineJoin: "round"
      }).addTo(map);

      route.bindTooltip(
        `${escapeHTML(line.name)} — ${escapeHTML(line.modeLabel || line.mode)}`,
        { sticky: true }
      );

      routeLayers.set(line.id, {
        route,
        casing,
        mode
      });
    });
  }

  function renderStations() {
    if (!map) return;

    stationMarkers.clear();

    STATIONS.forEach(station => {
      const point = getCoordinates(station.id);

      if (!point) return;

      const serving = getLinesAtStation(station.id) || [];
      const isHub = serving.length > 1;

      const marker = window.L.circleMarker(
        [point.lat, point.lng],
        {
          radius: isHub ? 9 : 7,
          color: "#ffffff",
          weight: 2,
          fillColor: isHub
            ? "#facc15"
            : safeColor(serving[0]?.color),
          fillOpacity: 1
        }
      ).addTo(map);

      marker.bindTooltip(
        escapeHTML(station.name),
        {
          permanent: true,
          direction: "top",
          offset: [0, -9],
          className: "metropulse-station-label"
        }
      );

      const lineNames = serving.length
        ? serving.map(line => escapeHTML(line.id)).join(", ")
        : "Demo station";

      marker.bindPopup(
        `<div style="min-width:160px">
          <strong>${escapeHTML(station.name)}</strong>
          <div style="margin-top:5px;font-size:12px">
            Station code: ${escapeHTML(station.code)}
          </div>
          <div style="margin-top:5px;font-size:12px">
            Services: ${lineNames}
          </div>
          <div style="margin-top:8px;font-size:11px;color:#64748b">
            Demonstration network
          </div>
        </div>`
      );

      marker.on("click", () => selectStation(station.id));

      stationMarkers.set(station.id, marker);
    });
  }

  function updateSelectedStationHighlight() {
    if (!map) return;

    const point = getCoordinates(state.selectedStationId);

    if (!point) return;

    if (selectedStationMarker) {
      map.removeLayer(selectedStationMarker);
    }

    selectedStationMarker = window.L.circleMarker(
      [point.lat, point.lng],
      {
        radius: 17,
        color: "#facc15",
        weight: 2.5,
        dashArray: "5 5",
        fillColor: "#facc15",
        fillOpacity: 0.08,
        interactive: false
      }
    ).addTo(map);
  }

  function createVehicleIcon(vehicle, line) {
    const selected = state.selectedVehicleId === vehicle.id;
    const delayed = Number(vehicle.delayMin) > 0;

    const html = `
      <div style="
        position:relative;
        width:38px;
        height:32px;
        display:flex;
        align-items:center;
        justify-content:center;
        background:${safeColor(line.color)};
        color:white;
        border:2px solid ${selected ? "#facc15" : "#ffffff"};
        border-radius:9px;
        font-size:10px;
        font-weight:800;
        box-shadow:0 3px 9px rgba(0,0,0,.45)
      ">
        ${escapeHTML(line.id)}
        ${delayed
          ? '<span style="position:absolute;top:-6px;right:-6px;width:11px;height:11px;border:2px solid white;border-radius:50%;background:#ef4444"></span>'
          : ""}
      </div>`;

    return window.L.divIcon({
      className: "metropulse-vehicle-icon",
      html,
      iconSize: [38, 32],
      iconAnchor: [19, 16]
    });
  }

  function getVehiclePopupHTML(vehicle, line) {
    return `
      <div>
        <strong>${escapeHTML(vehicle.id)}</strong>
        <div>${escapeHTML(line.name)}</div>
        <div>Passenger load: ${Math.round(vehicle.occupancy)}%</div>
        <div>Delay: ${Math.round(vehicle.delayMin)} minutes</div>
        <div style="font-size:11px;color:#64748b;margin-top:5px">
          Simulated vehicle position
        </div>
      </div>`;
  }

  function renderVehicles() {
    if (!map) return;

    state.vehicles.forEach(vehicle => {
      const line = getLine(vehicle.lineId);
      const point = getVehiclePosition(vehicle);

      if (!line || !point) return;

      let marker = vehicleMarkers.get(vehicle.id);

      if (!marker) {
        marker = window.L.marker(
          [point.lat, point.lng],
          {
            icon: createVehicleIcon(vehicle, line),
            keyboard: true,
            title: `${vehicle.id} — ${line.name}`
          }
        ).addTo(map);

        marker.bindPopup(getVehiclePopupHTML(vehicle, line));

        marker.on("click", () => selectVehicle(vehicle.id));

        vehicleMarkers.set(vehicle.id, marker);

      } else {
        marker.setLatLng([point.lat, point.lng]);
        marker.setIcon(createVehicleIcon(vehicle, line));
        marker.setPopupContent(getVehiclePopupHTML(vehicle, line));
      }
    });

    vehicleMarkers.forEach((marker, id) => {
      if (!state.vehicles.some(vehicle => vehicle.id === id)) {
        map.removeLayer(marker);
        vehicleMarkers.delete(id);
      }
    });

    applyModeFilter(state.activeModeFilter || "all");
  }

  function updateVehicleMarkers() {
    if (!map) return;

    state.vehicles.forEach(vehicle => {
      const marker = vehicleMarkers.get(vehicle.id);
      const line = getLine(vehicle.lineId);
      const point = getVehiclePosition(vehicle);

      if (!marker || !line || !point) return;

      marker.setLatLng([point.lat, point.lng]);
      marker.setPopupContent(getVehiclePopupHTML(vehicle, line));
    });
  }

  function applyModeFilter(mode) {
    if (!map) return;

    mode = ["all", "bus", "metro"].includes(mode)
      ? mode
      : "all";

    state.activeModeFilter = mode;

    routeLayers.forEach(layer => {
      const visible = mode === "all" || layer.mode === mode;

      [layer.casing, layer.route].forEach(item => {
        if (visible && !map.hasLayer(item)) {
          item.addTo(map);
        } else if (!visible && map.hasLayer(item)) {
          map.removeLayer(item);
        }
      });
    });

    state.vehicles.forEach(vehicle => {
      const marker = vehicleMarkers.get(vehicle.id);
      const line = getLine(vehicle.lineId);

      if (!marker || !line) return;

      const visible =
        mode === "all" || getLineMode(line) === mode;

      if (visible && !map.hasLayer(marker)) {
        marker.addTo(map);
      } else if (!visible && map.hasLayer(marker)) {
        map.removeLayer(marker);
      }
    });

    renderFleetList();
  }

  function computeUpcomingArrivals(stationId) {
    const arrivals = [];

    state.vehicles.forEach(vehicle => {
      const line = getLine(vehicle.lineId);

      if (!line || !Array.isArray(line.stations) || line.stations.length < 2) {
        return;
      }

      const stationIndex = line.stations.indexOf(stationId);

      if (stationIndex < 0) return;

      const maxSegment = line.stations.length - 2;

      const segmentIndex = Math.max(
        0,
        Math.min(
          maxSegment,
          Math.floor(Number(vehicle.segmentIndex) || 0)
        )
      );

      const progress = Math.max(
        0,
        Math.min(1, Number(vehicle.progress) || 0)
      );

      const direction = Number(vehicle.direction) === -1 ? -1 : 1;

      let remainingSegments;

      if (direction === 1) {
        remainingSegments = stationIndex > segmentIndex
          ? stationIndex - segmentIndex - progress
          : (
              line.stations.length - 1 - segmentIndex - progress
            ) + (
              line.stations.length - 1 - stationIndex
            );

      } else {
        remainingSegments = stationIndex <= segmentIndex
          ? segmentIndex - stationIndex + progress
          : segmentIndex + progress + stationIndex;
      }

      const segmentMinutes =
        Number(line.segmentMinutes) > 0
          ? Number(line.segmentMinutes)
          : 3;

      const etaMin = Math.max(
        1,
        Math.round(
          remainingSegments * segmentMinutes +
          Math.max(0, Number(vehicle.delayMin) || 0)
        )
      );

      const terminusId = direction === 1
        ? line.stations[line.stations.length - 1]
        : line.stations[0];

      const terminus = getStation(terminusId);

      arrivals.push({
        vehicleId: vehicle.id,
        line,
        terminus: terminus?.name || "Unknown",
        etaMin,
        occupancy: vehicle.occupancy,
        delayMin: vehicle.delayMin
      });
    });

    return arrivals.sort((a, b) => a.etaMin - b.etaMin);
  }

  function selectStation(stationId) {
    const station = getStation(stationId);

    if (!station) return;

    state.selectedStationId = stationId;
    state.selectedVehicleId = null;

    const select = el("station-select");

    if (select) {
      select.value = stationId;
      select.hidden = false;
    }

    updateSelectedStationHighlight();

    const point = getCoordinates(stationId);

    if (map && point) {
      map.setView(
        [point.lat, point.lng],
        STATION_FOCUS_ZOOM,
        {
          animate: true,
          duration: 0.6
        }
      );
    }

    renderVehicles();
    renderInspector();
    renderFleetList();
  }

  function centreMapOnStation(stationId, requestId) {
    const point = getCoordinates(stationId);

    if (!map || !point) return;

    const applyCentre = () => {
      if (!map || requestId !== focusRequest) return;

      map.invalidateSize({
        pan: false,
        animate: false
      });

      map.setView(
        [point.lat, point.lng],
        STATION_FOCUS_ZOOM,
        { animate: false }
      );
    };

    requestAnimationFrame(() => {
      if (!map || requestId !== focusRequest) return;

      applyCentre();
      requestAnimationFrame(applyCentre);
      window.setTimeout(applyCentre, 300);
    });
  }

  function focusStation(stationId) {
    const station = getStation(stationId);
    const point = getCoordinates(stationId);

    if (!station || !point) {
      console.warn(
        "MetroPulse: station coordinates not found:",
        stationId
      );

      showToast("Station location could not be found.");
      return;
    }

    focusRequest++;

    const requestId = focusRequest;

    if (focusTimer) clearTimeout(focusTimer);
    if (focusFrame) cancelAnimationFrame(focusFrame);

    const mapTab = el("live-map-section")
      ? "live-map-section"
      : "tracker-view";

    if (window.MetroPulseApp?.switchTab) {
      window.MetroPulseApp.switchTab(mapTab);
    }

    state.selectedStationId = stationId;
    state.selectedVehicleId = null;

    const select = el("station-select");

    if (select) {
      select.value = stationId;
      select.hidden = false;
    }

    focusTimer = window.setTimeout(() => {
      focusTimer = null;

      if (requestId !== focusRequest) return;

      if (!map && !initializeMap()) return;
      if (!map) return;

      updateSelectedStationHighlight();
      centreMapOnStation(stationId, requestId);
      renderVehicles();
      renderInspector();
      renderFleetList();

      if (!animFrameId) {
        startAnimation();
      }
    }, 400);
  }

  function selectVehicle(vehicleId) {
    const vehicle = state.vehicles.find(
      item => item.id === vehicleId
    );

    if (!vehicle) return;

    state.selectedVehicleId = vehicleId;

    updateVehicleMarkers();
    renderInspector();
    renderFleetList();

    const marker = vehicleMarkers.get(vehicleId);

    if (marker && map) {
      marker.openPopup();
      map.panTo(marker.getLatLng());
    }
  }

  function renderInspector() {
    const titleEl = el("inspector-title");
    const bodyEl = el("inspector-body");
    const stationSelect = el("station-select");

    if (!titleEl || !bodyEl) return;

    if (state.selectedVehicleId) {
      const vehicle = state.vehicles.find(
        item => item.id === state.selectedVehicleId
      );

      if (vehicle) {
        const line = getLine(vehicle.lineId);
        const point = getVehiclePosition(vehicle);

        const nextId =
          Number(vehicle.direction) === -1
            ? point?.fromId
            : point?.toId;

        const nextStation = getStation(nextId);

        const status = Number(vehicle.delayMin) > 0
          ? `<span class="badge badge-warning">+${Math.round(vehicle.delayMin)} min delay</span>`
          : '<span class="badge badge-success">On Schedule</span>';

        titleEl.textContent = `Unit ${vehicle.id} Telemetry`;

        if (stationSelect) {
          stationSelect.hidden = true;
        }

        bodyEl.innerHTML = `
          <div class="arrival-row">
            <div>
              <span class="line-pill" style="background:${safeColor(line?.color)}">
                ${escapeHTML(line?.name || vehicle.lineId)}
              </span>
              <strong>${escapeHTML(line?.modeLabel || line?.mode || "Transit")}</strong>
            </div>
            ${status}
          </div>

          <div class="arrival-row">
            <span class="muted">Next Stop</span>
            <strong>${escapeHTML(nextStation?.name || "Calculating")}</strong>
          </div>

          <div class="arrival-row">
            <span class="muted">Current Speed</span>
            <strong>${state.simPaused ? 0 : Math.round(vehicle.speedKmh)} km/h</strong>
          </div>

          <div class="arrival-row">
            <span class="muted">Passenger Load</span>
            <strong style="color:${getCrowdColor(vehicle.occupancy)}">
              ${Math.round(vehicle.occupancy)}%
              (${Math.round(vehicle.capacity * vehicle.occupancy / 100)}/${vehicle.capacity})
            </strong>
          </div>

          <p class="muted" style="font-size:.75rem">
            Demonstration simulation data — not actual GPS tracking.
          </p>

          <button type="button" class="btn btn-secondary btn-sm" id="back-to-station-btn">
            ← Back to Station Arrivals
          </button>
        `;

        el("back-to-station-btn")?.addEventListener("click", () => {
          state.selectedVehicleId = null;

          if (stationSelect) {
            stationSelect.hidden = false;
          }

          renderVehicles();
          renderInspector();
          renderFleetList();
        });

        return;
      }

      state.selectedVehicleId = null;
    }

    if (stationSelect) {
      stationSelect.hidden = false;
    }

    const station =
      getStation(state.selectedStationId) || STATIONS[0];

    if (!station) return;

    if (stationSelect) {
      stationSelect.value = station.id;
    }

    titleEl.textContent = `${station.name} Arrivals`;

    const arrivals = computeUpcomingArrivals(station.id);

    const accessText = station.accessible
      ? "♿ Step-free Access"
      : "Steps Only";

    if (!arrivals.length) {
      bodyEl.innerHTML = `
        <div class="muted">
          Zone ${escapeHTML(station.zone)} • ${accessText}
        </div>
        <p class="muted">
          No scheduled demo arrivals at this station.
        </p>
      `;

      return;
    }

    bodyEl.innerHTML = `
      <div class="muted" style="font-size:.8rem">
        Zone ${escapeHTML(station.zone)} • ${accessText}
      </div>

      ${arrivals.slice(0, 4).map(arrival => `
        <div
          class="arrival-row"
          data-vehicle-id="${escapeHTML(arrival.vehicleId)}"
          style="cursor:pointer"
        >
          <div>
            <span class="line-pill" style="background:${safeColor(arrival.line.color)}">
              ${escapeHTML(arrival.line.id)}
            </span>

            <strong>To ${escapeHTML(arrival.terminus)}</strong>

            <div class="muted" style="font-size:.78rem">
              Unit ${escapeHTML(arrival.vehicleId)}
              • Load ${Math.round(arrival.occupancy)}%
              ${arrival.delayMin > 0
                ? ` • +${Math.round(arrival.delayMin)}m delay`
                : ""}
            </div>
          </div>

          <span class="badge ${arrival.delayMin > 0 ? "badge-warning" : "badge-info"}">
            ${arrival.etaMin} min
          </span>
        </div>
      `).join("")}

      <p class="muted" style="font-size:.75rem">
        Estimated arrivals use simulated vehicle movement.
      </p>
    `;

    bodyEl.querySelectorAll("[data-vehicle-id]").forEach(row => {
      row.addEventListener("click", () => {
        selectVehicle(row.getAttribute("data-vehicle-id"));
      });
    });
  }

  function renderFleetList() {
    const listEl = el("fleet-list");
    const countBadge = el("fleet-count-badge");

    if (!listEl) return;

    const filtered = state.vehicles.filter(vehicle => {
      const line = getLine(vehicle.lineId);

      return line && (
        state.activeModeFilter === "all" ||
        getLineMode(line) === state.activeModeFilter
      );
    });

    if (countBadge) {
      countBadge.textContent = `${filtered.length} demo vehicles`;
    }

    listEl.innerHTML = filtered.map(vehicle => {
      const line = getLine(vehicle.lineId);
      const point = getVehiclePosition(vehicle);

      const target = getStation(
        Number(vehicle.direction) === -1
          ? point?.fromId
          : point?.toId
      );

      const selected =
        state.selectedVehicleId === vehicle.id;

      return `
        <div
          class="fleet-item ${selected ? "selected" : ""}"
          data-vehicle-id="${escapeHTML(vehicle.id)}"
          tabindex="0"
          role="button"
          aria-label="Select vehicle ${escapeHTML(vehicle.id)}"
        >
          <div>
            <span class="line-pill" style="background:${safeColor(line?.color)}">
              ${escapeHTML(vehicle.id)}
            </span>
            <span>→ ${escapeHTML(target?.code || "--")}</span>
          </div>

          <div>
            <span style="font-weight:600;color:${getCrowdColor(vehicle.occupancy)}">
              ${Math.round(vehicle.occupancy)}%
            </span>

            ${vehicle.delayMin > 0
              ? `<span class="badge badge-warning" style="margin-left:4px">
                  +${Math.round(vehicle.delayMin)}m
                </span>`
              : ""}
          </div>
        </div>
      `;
    }).join("");

    listEl.querySelectorAll(".fleet-item").forEach(item => {
      const select = () => {
        selectVehicle(item.getAttribute("data-vehicle-id"));
      };

      item.addEventListener("click", select);

      item.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          select();
        }
      });
    });
  }

  function updateNetworkStatusStrip() {
    const statusEl = el("strip-network-status");
    const dashboardStatus = el("network-status");

    const fleetEl = el("strip-active-fleet");
    const dashboardFleet = el("active-fleet");

    const ontimeEl = el("strip-ontime-rate");
    const dashboardOntime = el("on-time-rate");
    const kpiOntime = el("kpi-ontime");

    const delayed = state.vehicles.filter(
      vehicle => Number(vehicle.delayMin) > 0
    ).length;

    const onTime = Math.max(
      78,
      100 - delayed * 3.6
    ).toFixed(1);

    if (fleetEl) {
      fleetEl.textContent = `${state.vehicles.length} Vehicles`;
    }

    if (dashboardFleet) {
      dashboardFleet.textContent = state.vehicles.length;
    }

    if (ontimeEl) {
      ontimeEl.textContent = `${onTime}%`;
    }

    if (dashboardOntime) {
      dashboardOntime.textContent = `${onTime}%`;
    }

    if (kpiOntime) {
      kpiOntime.textContent = `${onTime}%`;
    }

    const status = delayed === 0
      ? ["Normal Operations", "text-success"]
      : delayed <= 2
        ? [`Minor Delays (${delayed})`, "text-warning"]
        : [`Service Disruption (${delayed})`, "text-danger"];

    if (statusEl) {
      statusEl.textContent = status[0];
      statusEl.className = `chip-value ${status[1]}`;
    }

    if (dashboardStatus) {
      dashboardStatus.textContent = status[0];

      dashboardStatus.classList.remove(
        "text-success",
        "text-warning",
        "text-danger"
      );

      dashboardStatus.classList.add(status[1]);
    }
  }

  function stepSimulation(dt) {
    if (state.simPaused) return;

    state.vehicles.forEach(vehicle => {
      const line = getLine(vehicle.lineId);

      if (!line || !Array.isArray(line.stations) || line.stations.length < 2) {
        return;
      }

      const direction =
        Number(vehicle.direction) === -1 ? -1 : 1;

      const speed =
        Number(line.speed) > 0
          ? Number(line.speed)
          : 0.04;

      const simSpeed =
        Number(state.simSpeed) > 0
          ? Number(state.simSpeed)
          : 1;

      const delayFactor =
        Number(vehicle.delayMin) > 0 ? 0.65 : 1;

      vehicle.progress +=
        speed * simSpeed * delayFactor * dt * direction;

      const maxSegment = line.stations.length - 2;

      if (vehicle.progress >= 1) {
        if (vehicle.segmentIndex < maxSegment) {
          vehicle.segmentIndex++;
          vehicle.progress -= 1;
        } else {
          vehicle.progress = 1;
          vehicle.direction = -1;
        }

        vehicle.occupancy = Math.min(
          96,
          Math.max(
            20,
            vehicle.occupancy +
              Math.round((Math.random() - 0.48) * 8)
          )
        );

      } else if (vehicle.progress <= 0) {
        if (vehicle.segmentIndex > 0) {
          vehicle.segmentIndex--;
          vehicle.progress += 1;
        } else {
          vehicle.progress = 0;
          vehicle.direction = 1;
        }

        vehicle.occupancy = Math.min(
          96,
          Math.max(
            20,
            vehicle.occupancy +
              Math.round((Math.random() - 0.48) * 8)
          )
        );
      }
    });

    updateVehicleMarkers();
  }

  function animationLoop(timestamp) {
    if (!map) {
      animFrameId = null;
      return;
    }

    if (lastTimestamp === null) {
      lastTimestamp = timestamp;
    }

    const dt = Math.min(
      0.1,
      Math.max(0, (timestamp - lastTimestamp) / 1000)
    );

    lastTimestamp = timestamp;

    stepSimulation(dt);

    uiRefreshTimer += dt;

    if (uiRefreshTimer >= 1) {
      uiRefreshTimer = 0;

      renderInspector();
      renderFleetList();
      updateNetworkStatusStrip();
    }

    animFrameId = requestAnimationFrame(animationLoop);
  }

  function triggerSimulatedDelay() {
    const clean = state.vehicles.filter(
      vehicle => Number(vehicle.delayMin) === 0
    );

    if (!clean.length) {
      state.vehicles.forEach(vehicle => {
        vehicle.delayMin = 0;
      });

      state.alerts.unshift({
        id: `ALT-${Date.now()}`,
        lineId: "M1",
        severity: "info",
        title: "All Routes Cleared",
        detail:
          "Simulated delays cleared across City Bus and Metro services.",
        timestamp: "Just now"
      });

      showToast("All simulated delays cleared.");

    } else {
      const target =
        clean[Math.floor(Math.random() * clean.length)];

      const line = getLine(target.lineId);
      const added = Math.floor(Math.random() * 4) + 3;

      target.delayMin = added;

      state.alerts.unshift({
        id: `ALT-${Date.now()}`,
        lineId: target.lineId,
        severity: added >= 5 ? "high" : "medium",
        title: `${line?.name || target.lineId} Delay Alert (+${added} min)`,
        detail:
          `Unit ${target.id} has a simulated delay. Arrival estimates are updated.`,
        timestamp: "Just now"
      });

      showToast(
        `Simulated +${added}m delay on ${target.id} (${line?.name || target.lineId})`
      );
    }

    updateVehicleMarkers();
    updateNetworkStatusStrip();
    renderInspector();
    renderFleetList();

    window.MetroPulseAnalytics?.refresh?.();
  }

  function toggleRushHour(button) {
    rushActive = !rushActive;

    button?.classList.toggle("active", rushActive);

    if (button) {
      button.textContent = rushActive
        ? "🔥 Rush Active"
        : "🌅 Rush Hour";
    }

    state.vehicles.forEach(vehicle => {
      if (rushActive) {
        originalOccupancy.set(vehicle.id, vehicle.occupancy);

        vehicle.occupancy = Math.min(
          95,
          Math.max(76, vehicle.occupancy + 24)
        );

      } else {
        const original = originalOccupancy.get(vehicle.id);

        if (original !== undefined) {
          vehicle.occupancy = original;
        }
      }
    });

    if (!rushActive) {
      originalOccupancy.clear();
    }

    renderInspector();
    renderFleetList();
    updateNetworkStatusStrip();

    window.MetroPulseAnalytics?.refresh?.();

    showToast(
      rushActive
        ? "Simulated rush-hour passenger demand activated."
        : "Simulated passenger demand returned to normal."
    );
  }

  function initControls() {
    const stationSelect = el("station-select");

    if (stationSelect && !stationSelect.dataset.trackerInitialized) {
      stationSelect.innerHTML = STATIONS.map(station => {
        return `
          <option value="${escapeHTML(station.id)}">
            ${escapeHTML(station.name)}
          </option>
        `;
      }).join("");

      stationSelect.value = state.selectedStationId;

      stationSelect.addEventListener("change", event => {
        selectStation(event.target.value);
      });

      stationSelect.dataset.trackerInitialized = "true";
    }

    document.querySelectorAll(".filter-btn").forEach(button => {
      if (button.dataset.trackerInitialized) return;

      button.dataset.trackerInitialized = "true";

      button.addEventListener("click", () => {
        document.querySelectorAll(".filter-btn").forEach(item => {
          item.classList.remove("active");
        });

        button.classList.add("active");

        applyModeFilter(
          button.getAttribute("data-mode") || "all"
        );
      });
    });

    const play = el("sim-play-pause");
    const dot = el("sim-status-dot");

    if (play && !play.dataset.trackerInitialized) {
      play.dataset.trackerInitialized = "true";

      play.textContent = state.simPaused
        ? "▶ Resume"
        : "⏸ Pause";

      dot?.classList.toggle("paused", state.simPaused);

      play.addEventListener("click", () => {
        state.simPaused = !state.simPaused;

        play.textContent = state.simPaused
          ? "▶ Resume"
          : "⏸ Pause";

        dot?.classList.toggle("paused", state.simPaused);

        renderInspector();
      });
    }

    const speed = el("sim-speed-btn");

    if (speed && !speed.dataset.trackerInitialized) {
      speed.dataset.trackerInitialized = "true";

      const speeds = [1, 2, 4];

      speed.textContent = `${state.simSpeed}x Speed`;

      speed.addEventListener("click", () => {
        const index = speeds.indexOf(Number(state.simSpeed));

        state.simSpeed = speeds[(index + 1) % speeds.length];

        speed.textContent = `${state.simSpeed}x Speed`;
      });
    }

    const delay = el("sim-delay-btn");

    if (delay && !delay.dataset.trackerInitialized) {
      delay.dataset.trackerInitialized = "true";

      delay.addEventListener("click", triggerSimulatedDelay);
    }

    const rush = el("sim-rush-btn");

    if (rush && !rush.dataset.trackerInitialized) {
      rush.dataset.trackerInitialized = "true";

      rush.addEventListener("click", () => {
        toggleRushHour(rush);
      });
    }
  }

  function init() {
    if (initialized) {
      refresh();
      return;
    }

    initialized = true;

    console.log("Initializing MetroPulse Tracker...");

    initControls();

    const ready = initializeMap();

    updateNetworkStatusStrip();
    renderInspector();
    renderFleetList();

    if (ready) {
      startAnimation();
    }

    window.addEventListener("resize", () => {
      if (resizeTimer) {
        clearTimeout(resizeTimer);
      }

      resizeTimer = window.setTimeout(() => {
        if (map) {
          map.invalidateSize({
            pan: false,
            animate: false
          });
        }
      }, 180);
    });

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && map) {
        window.setTimeout(() => {
          if (map) {
            map.invalidateSize({
              pan: false,
              animate: false
            });
          }
        }, 200);
      }
    });

    console.log("MetroPulse Tracker initialized.");
  }

  function refresh() {
    if (!map) {
      if (initializeMap()) {
        startAnimation();
        renderInspector();
        renderFleetList();
        updateNetworkStatusStrip();
      }

      return;
    }

    window.setTimeout(() => {
      if (!map) return;

      map.invalidateSize({
        pan: false,
        animate: false
      });
    }, 150);
  }

  function getMap() {
    return map;
  }

  return {
    init,
    refresh,
    getMap,
    selectStation,
    selectVehicle,
    focusStation
  };

})();

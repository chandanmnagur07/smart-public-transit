
window.MetroPulsePlanner = (() => {
  "use strict";

  const {
    STATIONS, LINES, SAVED_ROUTES, TIER_DISCOUNTS, state, getStation, getLine
  } = window.MetroPulseData;

  let hasCalculated = false;

  function getLineCrowd(lineId) {
    const vehicles = state.vehicles.filter(v => v.lineId === lineId);
    if (!vehicles.length) return 50;
    return Math.round(vehicles.reduce((sum, v) => sum + (v.occupancy / Math.max(1, v.capacity)) * 100, 0) / vehicles.length);
  }

  function getCrowdLabel(value) {
    if (value < 40) return "Low";
    if (value < 70) return "Moderate";
    if (value < 90) return "High";
    return "Very High";
  }

  function getCrowdColor(value) {
    if (value < 40) return "#059669";
    if (value < 70) return "#0284c7";
    if (value < 90) return "#d97706";
    return "#dc2626";
  }

  function getAccessibilityInfo(stationIds) {
    const stations = [...new Set(stationIds)].map(getStation).filter(Boolean);
    const inaccessible = stations.filter(s => !s.accessible);
    return { accessible: inaccessible.length === 0, issues: inaccessible.length, stations: inaccessible };
  }

  function buildAdjacency() {
    const edges = [];
    for (const line of LINES) {
      const vehicles = state.vehicles.filter(v => v.lineId === line.id);
      const delay = vehicles.length ? vehicles.reduce((sum, v) => sum + Number(v.delayMin || 0), 0) / vehicles.length : 0;
      const minutes = Math.max(1, line.segmentMinutes + Math.round(delay * 0.5));
      const crowd = getLineCrowd(line.id);

      for (let i = 0; i < line.stations.length - 1; i++) {
        const from = line.stations[i], to = line.stations[i + 1];
        const a = getStation(from), b = getStation(to);
        if (!a || !b) continue;

        const distance = Math.max(0.8, +(Math.hypot(a.x - b.x, a.y - b.y) / 95).toFixed(2));
        edges.push({ from, to, lineId: line.id, minutes, distance, crowd });
        edges.push({ from: to, to: from, lineId: line.id, minutes, distance, crowd });
      }
    }
    return edges;
  }

  function getAlgorithmPriority(value) {
    const aliases = {
      balanced: "fastest", fastest: "fastest", cheapest: "lowest_fare",
      lowest_fare: "lowest_fare", fewest: "fewest_transfers",
      fewest_transfers: "fewest_transfers", least_crowded: "least_crowded",
      accessible: "accessible"
    };
    return aliases[value] || "fastest";
  }

  function getDropdownPriority(value) {
    return ({ lowest_fare: "cheapest", fewest_transfers: "fewest" })[value] || value;
  }

  function ensurePriorityOptions(select) {
    if (!select) return;
    [["least_crowded", "Least Crowded"], ["accessible", "Accessibility First"]].forEach(([value, label]) => {
      if (![...select.options].some(o => o.value === value)) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        select.appendChild(option);
      }
    });
  }

  function findBestRoute(originId, destId, priority = "fastest", passengerTier = "regular") {
    if (!originId || !destId || originId === destId || !getStation(originId) || !getStation(destId)) return null;

    priority = getAlgorithmPriority(priority);
    const edges = buildAdjacency();
    const tier = TIER_DISCOUNTS[passengerTier] || TIER_DISCOUNTS.regular;
    const startKey = `${originId}|START`;
    const costs = new Map([[startKey, 0]]);
    const meta = new Map([[startKey, { minutes: 0, transfers: 0, stops: 0, distance: 0, fare: 0, crowdTotal: 0, crowdSamples: 0 }]]);
    const previous = new Map();
    const visited = new Set();
    const queue = [{ key: startKey, stationId: originId, lineId: null, cost: 0 }];
    let bestEndKey = null;

    while (queue.length) {
      queue.sort((a, b) => a.cost - b.cost);
      const current = queue.shift();
      if (visited.has(current.key)) continue;
      visited.add(current.key);
      const currentMeta = meta.get(current.key);

      if (current.stationId === destId && current.lineId !== null) {
        bestEndKey = current.key;
        break;
      }

      for (const edge of edges) {
        if (edge.from !== current.stationId) continue;
        const line = getLine(edge.lineId);
        if (!line) continue;

        const firstBoard = current.lineId === null;
        const transfer = !firstBoard && current.lineId !== edge.lineId;
        const wait = firstBoard || transfer ? Math.ceil(line.headwayMin / 2) : 0;
        const transferTime = transfer ? 3 : 0;
        const stepMinutes = edge.minutes + wait + transferTime;
        const addedFare = (firstBoard || transfer ? line.baseFare : 0) + line.perStopFare;
        const nextStation = getStation(edge.to);
        let stepCost = stepMinutes;

        if (priority === "fewest_transfers") stepCost = (transfer ? 45 : 0) + stepMinutes * 0.5;
        if (priority === "lowest_fare") stepCost = addedFare * 25 + stepMinutes * 0.25;
        if (priority === "least_crowded") stepCost = stepMinutes + edge.crowd * 0.15;
        if (priority === "accessible") stepCost = stepMinutes + (nextStation && !nextStation.accessible ? 10000 : 0);

        const nextCost = current.cost + stepCost;
        const nextKey = `${edge.to}|${edge.lineId}`;

        if (!costs.has(nextKey) || nextCost < costs.get(nextKey)) {
          costs.set(nextKey, nextCost);
          meta.set(nextKey, {
            minutes: currentMeta.minutes + stepMinutes,
            transfers: currentMeta.transfers + (transfer ? 1 : 0),
            stops: currentMeta.stops + 1,
            distance: +(currentMeta.distance + edge.distance).toFixed(2),
            fare: +(currentMeta.fare + addedFare).toFixed(2),
            crowdTotal: currentMeta.crowdTotal + edge.crowd,
            crowdSamples: currentMeta.crowdSamples + 1
          });
          previous.set(nextKey, { fromKey: current.key, edge, wait, transferTime });
          queue.push({ key: nextKey, stationId: edge.to, lineId: edge.lineId, cost: nextCost });
        }
      }
    }

    if (!bestEndKey) return null;

    const rawEdges = [];
    let cursor = bestEndKey;
    while (previous.has(cursor)) {
      const link = previous.get(cursor);
      rawEdges.unshift({ ...link.edge, wait: link.wait, transferTime: link.transferTime });
      cursor = link.fromKey;
    }

    const legs = [];
    for (const edge of rawEdges) {
      const last = legs[legs.length - 1];
      if (last && last.lineId === edge.lineId) {
        last.stops.push(edge.to);
        last.minutes += edge.minutes;
        last.distance = +(last.distance + edge.distance).toFixed(2);
        last.crowdTotal += edge.crowd;
        last.crowdSamples++;
      } else {
        const line = getLine(edge.lineId);
        legs.push({
          lineId: edge.lineId, lineName: line.name, modeLabel: line.modeLabel,
          color: line.color, from: edge.from, stops: [edge.from, edge.to],
          minutes: edge.minutes + edge.wait + edge.transferTime,
          distance: edge.distance, crowdTotal: edge.crowd, crowdSamples: 1
        });
      }
    }

    legs.forEach(leg => {
      leg.averageCrowd = Math.round(leg.crowdTotal / leg.crowdSamples);
      delete leg.crowdTotal;
      delete leg.crowdSamples;
    });

    const summary = meta.get(bestEndKey);
    const stationIds = [originId, ...rawEdges.map(e => e.to)];
    const accessibility = getAccessibilityInfo(stationIds);
    const averageCrowd = summary.crowdSamples ? Math.round(summary.crowdTotal / summary.crowdSamples) : 0;

    return {
      origin: getStation(originId), destination: getStation(destId), priority, passengerTier,
      totalMinutes: summary.minutes, transfers: summary.transfers, totalStops: summary.stops,
      totalDistKm: summary.distance, baseFare: summary.fare,
      finalFare: +(summary.fare * tier.multiplier).toFixed(2),
      co2SavedKg: +(summary.distance * 0.16).toFixed(2),
      averageCrowd, crowdLabel: getCrowdLabel(averageCrowd),
      accessibility: accessibility.accessible, accessibilityIssues: accessibility.issues,
      inaccessibleStations: accessibility.stations, legs
    };
  }

  function getDepartureOffset(value) {
    if (value === "now" || value === "" || value == null) return 0;
    const offset = Number(value);
    return Number.isFinite(offset) && offset >= 0 ? offset : 0;
  }

  function formatArrivalClock(departureTime, journeyMinutes) {
    const date = new Date();
    date.setMinutes(date.getMinutes() + getDepartureOffset(departureTime) + journeyMinutes);
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function getRecommendation(route) {
    const messages = {
      fastest: "Selected to minimize estimated travel time.",
      fewest_transfers: "Selected to reduce changes between bus and metro services.",
      lowest_fare: "Selected to minimize estimated ticket cost.",
      least_crowded: "Selected to prefer services with lower simulated passenger occupancy."
    };
    if (route.priority === "accessible") {
      return route.accessibility
        ? "All stations on this route are marked accessible in the demo data."
        : "Some stations on this route are not marked accessible. Check station details before travelling.";
    }
    return messages[route.priority] || "Calculated using MetroPulse demonstration route data.";
  }

  function clearResults() {
    hasCalculated = false;
    const comparison = document.getElementById("route-comparison");
    const results = document.getElementById("route-results");
    const badge = document.getElementById("planner-badge");
    if (comparison) comparison.innerHTML = "";
    if (results) results.innerHTML = "";
    if (badge) {
      badge.textContent = "ROUTE PLANNER";
      badge.className = "section-tag";
    }
  }

  function renderComparison(originId, destId, activePriority, tier, onPick) {
    const container = document.getElementById("route-comparison");
    if (!container) return;
    if (!originId || !destId || originId === destId) {
      container.innerHTML = "";
      return;
    }

    const modes = [
      ["fastest", "⚡ Fastest"], ["fewest_transfers", "🔄 Fewest Transfers"],
      ["lowest_fare", "💰 Lowest Fare"], ["least_crowded", "👥 Least Crowded"],
      ["accessible", "♿ Accessibility First"]
    ];

    container.innerHTML = modes.map(([key, label]) => {
      const route = findBestRoute(originId, destId, key, tier);
      if (!route) return "";
      const active = key === activePriority;
      return `
        <div class="compare-card ${active ? "active" : ""}" data-priority="${key}" role="button" tabindex="0" aria-pressed="${active}">
          <small>${label}</small>
          <strong>${route.totalMinutes} min • ₹${route.finalFare.toFixed(2)}</strong>
          <small>${route.transfers} transfer${route.transfers === 1 ? "" : "s"}</small>
          <small style="color:${getCrowdColor(route.averageCrowd)}">${route.crowdLabel} crowd (${route.averageCrowd}%)</small>
        </div>`;
    }).join("");

    container.querySelectorAll(".compare-card").forEach(card => {
      const selectRoute = () => onPick(card.dataset.priority);
      card.addEventListener("click", selectRoute);
      card.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          selectRoute();
        }
      });
    });
  }

  function renderItinerary(result, departureTime) {
    const container = document.getElementById("route-results");
    const badge = document.getElementById("planner-badge");
    if (!container) return;

    if (!result) {
      if (badge) {
        badge.textContent = "No Route Found";
        badge.className = "badge badge-warning";
      }
      container.innerHTML = `<div class="empty-state"><p>No suitable route was found. Please try another station combination.</p></div>`;
      return;
    }

    if (badge) {
      badge.textContent = `${result.legs.length} Leg${result.legs.length > 1 ? "s" : ""}`;
      badge.className = "badge badge-success";
    }

    const arrival = formatArrivalClock(departureTime, result.totalMinutes);
    const recommendation = getRecommendation(result);

    const legsHtml = result.legs.map((leg, index) => {
      const start = getStation(leg.from);
      const end = getStation(leg.stops[leg.stops.length - 1]);
      const names = leg.stops.map(id => getStation(id)?.name || id).join(" → ");
      return `
        ${index ? `<div class="transfer-note">🔄 Transfer at <strong>${start.name}</strong> (~3 min)</div>` : ""}
        <div class="itinerary-leg" style="border-left-color:${leg.color}">
          <div class="leg-head">
            <div>
              <span class="line-pill" style="background:${leg.color}">${leg.lineName}</span>
              <strong>${start.name} → ${end.name}</strong>
            </div>
            <span class="badge badge-info">${leg.modeLabel} • ~${leg.minutes} min</span>
          </div>
          <p class="muted">${leg.stops.length - 1} stops (${leg.distance} km): ${names}</p>
          <p class="muted">Simulated crowd: <strong style="color:${getCrowdColor(leg.averageCrowd)}">${getCrowdLabel(leg.averageCrowd)} (${leg.averageCrowd}%)</strong></p>
        </div>`;
    }).join("");

    const accessibilityMessage = result.accessibility
      ? "♿ All stations on this route are marked accessible."
      : `⚠️ ${result.accessibilityIssues} station(s) are not marked accessible: ${result.inaccessibleStations.map(s => s.name).join(", ")}`;

    container.innerHTML = `
      <div class="route-summary-banner">
        <div class="summary-metric"><span>Total Distance</span><strong>${result.totalDistKm} km</strong></div>
        <div class="summary-metric"><span>Total Duration</span><strong>${result.totalMinutes} min</strong></div>
        <div class="summary-metric"><span>Estimated Arrival</span><strong>${arrival}</strong></div>
        <div class="summary-metric"><span>Ticket Fare</span><strong>₹${result.finalFare.toFixed(2)}</strong></div>
        <div class="summary-metric"><span>CO₂ Saved</span><strong class="text-success">${result.co2SavedKg} kg</strong></div>
      </div>
      <div style="margin-top:1rem;padding:1rem;border-radius:12px;background:var(--bg-elevated,#f8fafc);border:1px solid var(--border,#e2e8f0)">
        <strong>🧭 MetroPulse Route Recommendation</strong>
        <p style="margin:0.5rem 0">${recommendation}</p>
        <div style="display:flex;flex-wrap:wrap;gap:1rem;margin-top:0.5rem">
          <span>👥 Crowd: <strong style="color:${getCrowdColor(result.averageCrowd)}">${result.crowdLabel} (${result.averageCrowd}%)</strong></span>
          <span>🔄 Transfers: <strong>${result.transfers}</strong></span>
        </div>
        <p style="margin:0.75rem 0 0">${accessibilityMessage}</p>
      </div>
      <div class="itinerary-steps">${legsHtml}</div>
      <div class="mt-lg" style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap">
        <span class="muted">Includes ${result.transfers} transfer${result.transfers === 1 ? "" : "s"} • ${result.totalStops} stops total</span>
        <button type="button" class="btn btn-primary btn-sm" id="book-planned-route-btn">🎫 Book This Route (₹${result.finalFare.toFixed(2)})</button>
      </div>
      <p class="muted" style="font-size:0.78rem;margin-top:1rem">Demo estimates only. Vehicle occupancy, travel times, fares and accessibility records are not live official data.</p>`;

    document.getElementById("book-planned-route-btn")?.addEventListener("click", () => {
      window.MetroPulseApp?.prefillTicketFromRoute(result.origin.id, result.destination.id, result.passengerTier);
    });
  }

  function init() {
    const form = document.getElementById("route-planner-form");
    const origin = document.getElementById("origin-select");
    const destination = document.getElementById("destination-select");
    const swap = document.getElementById("swap-stations-btn");
    const departure = document.getElementById("departure-time");
    const priority = document.getElementById("route-priority");
    const tier = document.getElementById("passenger-type");
    const savedBox = document.getElementById("saved-routes-list");

    if (!form || !origin || !destination) return;
    ensurePriorityOptions(priority);

    const options = STATIONS.map(s => `<option value="${s.id}">${s.name} (${s.code})</option>`).join("");
    origin.innerHTML = options;
    destination.innerHTML = options;
    origin.value = getStation("STN-AP") ? "STN-AP" : STATIONS[0]?.id || "";
    destination.value = getStation("STN-UC") ? "STN-UC" : STATIONS[1]?.id || "";
    if (departure && !departure.value) departure.value = "now";

    function calculateRoute() {
      const selectedPriority = getAlgorithmPriority(priority?.value || "fastest");
      const selectedTier = tier?.value || "regular";
      const route = findBestRoute(origin.value, destination.value, selectedPriority, selectedTier);
      hasCalculated = true;
      renderComparison(origin.value, destination.value, selectedPriority, selectedTier, picked => {
        if (priority) priority.value = getDropdownPriority(picked);
        calculateRoute();
      });
      renderItinerary(route, departure?.value || "now");
    }

    if (savedBox && Array.isArray(SAVED_ROUTES)) {
      savedBox.innerHTML = SAVED_ROUTES.map((route, index) => `<button type="button" class="route-chip-btn" data-idx="${index}">${route.label}</button>`).join("");
      savedBox.querySelectorAll(".route-chip-btn").forEach(button => {
        button.addEventListener("click", () => {
          const route = SAVED_ROUTES[Number(button.dataset.idx)];
          if (!route) return;
          origin.value = route.from;
          destination.value = route.to;
          clearResults();
        });
      });
    }

    form.addEventListener("submit", event => {
      event.preventDefault();
      if (!origin.value || !destination.value) {
        clearResults();
        return;
      }
      if (origin.value === destination.value) {
        clearResults();
        const results = document.getElementById("route-results");
        if (results) results.innerHTML = `<div class="empty-state"><p>Starting point and destination cannot be the same. Please select two different stations.</p></div>`;
        const badge = document.getElementById("planner-badge");
        if (badge) {
          badge.textContent = "Invalid Selection";
          badge.className = "badge badge-warning";
        }
        return;
      }
      calculateRoute();
    });

    [origin, destination, priority, tier, departure].filter(Boolean).forEach(element => {
      element.addEventListener("change", clearResults);
    });

    swap?.addEventListener("click", () => {
      const temp = origin.value;
      origin.value = destination.value;
      destination.value = temp;
      clearResults();
    });

    clearResults();
  }

  return { init, findBestRoute, getLineCrowd, getCrowdLabel };
})();

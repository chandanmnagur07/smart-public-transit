
/**
 * MetroPulse — Crowd Monitoring & Transit Analytics Dashboard
 *
 * IMPORTANT:
 * All analytics are demonstration data.
 * They are not live transport statistics.
 */

window.MetroPulseAnalytics = (() => {
  const DATA = window.MetroPulseData;

  if (!DATA) {
    console.error("MetroPulseData is missing. Check data.js load order.");
    return {
      init() {},
      refresh() {}
    };
  }

  const LINES = DATA.LINES || [];
  const ANALYTICS_DATASETS = DATA.ANALYTICS_DATASETS || {};
  const state = DATA.state || { vehicles: [], alerts: [] };

  let activeDataset = "today";
  let hoveredBarIdx = -1;
  let barHitBoxes = [];
  let initialized = false;

  const MODE_SHARES = [
    { label: "Metro Rail", pct: 68, color: "#0284c7" },
    { label: "City Bus", pct: 32, color: "#d97706" }
  ];

  // ---------------------------------------
  // HELPERS
  // ---------------------------------------

  function getDataset() {
    return (
      ANALYTICS_DATASETS[activeDataset] ||
      ANALYTICS_DATASETS.today ||
      {
        ridership: 0,
        co2: 0,
        hourly: []
      }
    );
  }

  function getVehicles() {
    return Array.isArray(state.vehicles) ? state.vehicles : [];
  }

  function getAlerts() {
    return Array.isArray(state.alerts) ? state.alerts : [];
  }

  function getLineMode(line) {
    if (!line) return "";

    const mode = String(line.mode || "").toLowerCase();
    const label = String(line.modeLabel || "").toLowerCase();

    if (mode.includes("metro") || label.includes("metro")) {
      return "metro";
    }

    if (mode.includes("bus") || label.includes("bus")) {
      return "bus";
    }

    return mode || label;
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => {
      const entities = {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      };

      return entities[character];
    });
  }

  function setText(id, value) {
    const element = document.getElementById(id);

    if (element) {
      element.textContent = value;
    }
  }

  function setHTML(id, html) {
    const element = document.getElementById(id);

    if (element) {
      element.innerHTML = html;
    }
  }

  function averageCrowd(vehicles) {
    if (!vehicles.length) return 0;

    return Math.round(
      vehicles.reduce(
        (sum, vehicle) =>
          sum + (Number(vehicle.occupancy) || 0),
        0
      ) / vehicles.length
    );
  }

  function getOnTimeRate(vehicles) {
    if (!vehicles.length) return 0;

    const delayed = vehicles.filter(
      vehicle => Number(vehicle.delayMin) > 0
    ).length;

    return Math.max(
      0,
      Math.round(
        ((vehicles.length - delayed) / vehicles.length) * 100
      )
    );
  }

  function crowdDescription(value) {
    if (value >= 75) return "High";
    if (value >= 50) return "Moderate";
    return "Low";
  }

  function formatNumber(value) {
    const number = Number(value);

    if (!Number.isFinite(number)) {
      return "N/A";
    }

    return number.toLocaleString("en-IN");
  }

  // ---------------------------------------
  // KPI VALUES
  // ---------------------------------------

  function updateKPIs() {
    const data = getDataset();
    const vehicles = getVehicles();

    const crowd = averageCrowd(vehicles);
    const onTime = getOnTimeRate(vehicles);

    setText(
      "kpi-ridership",
      formatNumber(data.ridership)
    );

    setText(
      "kpi-co2",
      data.co2 ?? "N/A"
    );

    setText("kpi-crowd", `${crowd}%`);

    setText(
      "kpi-crowd-note",
      `${crowdDescription(crowd)} simulated demand`
    );

    setText("kpi-ontime", `${onTime}%`);
  }

  // ---------------------------------------
  // ANALYTICS OVERVIEW CARDS
  // ---------------------------------------

  function renderNewOverview() {
    const data = getDataset();
    const vehicles = getVehicles();

    const crowd = averageCrowd(vehicles);
    const onTime = getOnTimeRate(vehicles);

    const delayedCount = vehicles.filter(
      vehicle => Number(vehicle.delayMin) > 0
    ).length;

    const metroVehicles = vehicles.filter(vehicle => {
      const line = LINES.find(
        item => item.id === vehicle.lineId
      );

      return getLineMode(line) === "metro";
    });

    const busVehicles = vehicles.filter(vehicle => {
      const line = LINES.find(
        item => item.id === vehicle.lineId
      );

      return getLineMode(line) === "bus";
    });

    setHTML("crowd-overview", `
      <div class="analytics-summary">
        <strong>${crowd}%</strong>

        <p>${crowdDescription(crowd)} simulated passenger demand</p>

        <div class="crowd-bar-track">
          <div
            class="crowd-bar-fill"
            style="width:${Math.min(100, crowd)}%;">
          </div>
        </div>

        <small>Based on ${vehicles.length} simulated vehicles</small>
      </div>
    `);

    setHTML("performance-overview", `
      <div class="analytics-summary">
        <strong>${onTime}%</strong>

        <p>Simulated on-time performance</p>

        <p>${delayedCount} delayed vehicles</p>

        <small>
          ${vehicles.length} vehicles included in this calculation
        </small>
      </div>
    `);

    setHTML("ridership-overview", `
      <div class="analytics-summary">
        <strong>${formatNumber(data.ridership)}</strong>

        <p>Estimated demonstration ridership</p>

        <div class="mode-share-row">
          <span>Metro Rail</span>
          <strong>${metroVehicles.length} vehicles</strong>
        </div>

        <div class="mode-share-row">
          <span>City Bus</span>
          <strong>${busVehicles.length} vehicles</strong>
        </div>
      </div>
    `);

    setHTML("eco-overview", `
      <div class="analytics-summary">
        <strong>${escapeHTML(data.co2 ?? "N/A")}</strong>

        <p>Estimated CO₂ savings</p>

        <small>
          Demonstration estimate, not a measured environmental result
        </small>
      </div>
    `);
  }

  // ---------------------------------------
  // RIDERSHIP BAR CHART
  // ---------------------------------------

  function drawChart() {
    const canvas = document.getElementById("ridership-chart");

    if (!canvas) return;

    const ctx = canvas.getContext("2d");

    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    const dark =
      document.documentElement.getAttribute("data-theme") === "dark";

    const textColor = dark ? "#94a3b8" : "#475569";
    const gridColor = dark ? "#1e293b" : "#e2e8f0";
    const barDefault = dark ? "#38bdf8" : "#0284c7";

    ctx.clearRect(0, 0, width, height);

    const data = getDataset().hourly || [];

    barHitBoxes = [];

    if (!data.length) {
      ctx.fillStyle = textColor;
      ctx.font = "13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        "No demonstration data available",
        width / 2,
        height / 2
      );

      return;
    }

    const maxValue = Math.max(
      ...data.map(item => Number(item.riders) || 0),
      1000
    );

    const niceMax = Math.ceil(maxValue / 1000) * 1000;

    const padLeft = 52;
    const padRight = 18;
    const padTop = 20;
    const padBottom = 34;

    const chartWidth = width - padLeft - padRight;
    const chartHeight = height - padTop - padBottom;

    if (chartWidth <= 0 || chartHeight <= 0) return;

    ctx.font = "11px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    // Horizontal grid lines and Y-axis labels.
    for (let i = 0; i <= 4; i++) {
      const value = Math.round(niceMax * i / 4);

      const y =
        padTop + chartHeight - chartHeight * i / 4;

      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;

      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(width - padRight, y);
      ctx.stroke();

      ctx.fillStyle = textColor;

      ctx.fillText(
        value >= 1000
          ? `${(value / 1000).toFixed(1)}k`
          : String(value),
        padLeft - 8,
        y
      );
    }

    const slotWidth = chartWidth / data.length;
    const barWidth = Math.max(4, slotWidth * 0.62);

    data.forEach((item, index) => {
      const riders = Math.max(
        0,
        Number(item.riders) || 0
      );

      const barHeight =
        riders / niceMax * chartHeight;

      const x =
        padLeft +
        index * slotWidth +
        (slotWidth - barWidth) / 2;

      const y =
        padTop + chartHeight - barHeight;

      const radius = Math.min(5, barWidth / 2);

      barHitBoxes.push({
        x: padLeft + index * slotWidth,
        w: slotWidth,
        data: item,
        idx: index
      });

      ctx.fillStyle =
        index === hoveredBarIdx
          ? "#10b981"
          : barDefault;

      // Rounded bar.
      ctx.beginPath();

      ctx.moveTo(x, y + barHeight);
      ctx.lineTo(x, y + radius);

      ctx.quadraticCurveTo(
        x,
        y,
        x + radius,
        y
      );

      ctx.lineTo(
        x + barWidth - radius,
        y
      );

      ctx.quadraticCurveTo(
        x + barWidth,
        y,
        x + barWidth,
        y + radius
      );

      ctx.lineTo(
        x + barWidth,
        y + barHeight
      );

      ctx.closePath();
      ctx.fill();

      // X-axis labels.
      ctx.fillStyle = textColor;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";

      ctx.fillText(
        String(item.hour || ""),
        x + barWidth / 2,
        padTop + chartHeight + 8
      );
    });
  }

  // ---------------------------------------
  // ALERTS
  // ---------------------------------------

  function renderAlerts() {
    const feed = document.getElementById("alerts-feed");
    const badge = document.getElementById("alert-count-badge");

    const alerts = getAlerts();

    if (badge) {
      badge.textContent = `${alerts.length} Active`;
    }

    if (!feed) return;

    if (!alerts.length) {
      feed.innerHTML = `
        <p class="muted">
          No current demonstration alerts.
        </p>
      `;

      return;
    }

    feed.innerHTML = alerts.slice(0, 6).map(alert => {
      const severity =
        alert.severity === "high"
          ? "severity-high"
          : alert.severity === "info"
            ? "severity-info"
            : "";

      return `
        <div class="alert-item ${severity}">
          <div style="
            display:flex;
            justify-content:space-between;
            gap:0.5rem;
          ">
            <strong>
              ${escapeHTML(alert.title || "Transit Alert")}
            </strong>

            <span class="muted" style="
              font-size:0.75rem;
              white-space:nowrap;
            ">
              ${escapeHTML(alert.timestamp || "")}
            </span>
          </div>

          <div class="muted" style="
            font-size:0.83rem;
            margin-top:0.2rem;
          ">
            ${escapeHTML(alert.detail || "")}
          </div>
        </div>
      `;
    }).join("");
  }

  // ---------------------------------------
  // LINE ANALYTICS TABLE
  // ---------------------------------------

  function renderLineTable() {
    const tbody = document.getElementById("line-analytics-tbody");

    if (!tbody) return;

    const vehicles = getVehicles();

    tbody.innerHTML = LINES.map(line => {
      const units = vehicles.filter(
        vehicle => vehicle.lineId === line.id
      );

      const avgCrowd = averageCrowd(units);

      const maxDelay = units.length
        ? Math.max(
            ...units.map(
              vehicle => Number(vehicle.delayMin) || 0
            )
          )
        : 0;

      const crowdColor =
        avgCrowd >= 75
          ? "var(--danger)"
          : avgCrowd >= 55
            ? "var(--warning)"
            : "var(--success)";

      const delayBadge =
        maxDelay > 0
          ? `<span class="badge badge-warning">
               +${maxDelay} min delay
             </span>`
          : `<span class="badge badge-success">
               On Time
             </span>`;

      const lineName = escapeHTML(line.name || line.id);
      const lineMode = escapeHTML(
        line.modeLabel || line.mode || "Transit"
      );

      const lineColor = /^#[0-9a-f]{3,8}$/i.test(line.color || "")
        ? line.color
        : "#64748b";

      const headway = Number(line.headwayMin);

      return `
        <tr>
          <td>
            <span
              class="line-pill"
              style="background:${lineColor};"
            >
              ${lineName}
            </span>
          </td>

          <td>${lineMode}</td>

          <td>
            ${Number.isFinite(headway)
              ? `Every ${headway} min`
              : "N/A"}
          </td>

          <td>
            <span class="crowd-bar-track">
              <span
                class="crowd-bar-fill"
                style="
                  width:${avgCrowd}%;
                  background:${crowdColor};
                  display:block;
                ">
              </span>
            </span>

            <strong>${avgCrowd}%</strong>
          </td>

          <td>${delayBadge}</td>

          <td>${units.length} active</td>
        </tr>
      `;
    }).join("");
  }

  // ---------------------------------------
  // MODE SHARE DOUGHNUT CHART
  // ---------------------------------------

  function drawModeShareChart() {
    const canvas = document.getElementById("mode-share-chart");
    const legend = document.getElementById("mode-share-legend");

    if (!canvas || !legend) return;

    const ctx = canvas.getContext("2d");

    if (!ctx) return;

    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;

    const outerRadius = Math.min(
      88,
      canvas.width / 2 - 8,
      canvas.height / 2 - 8
    );

    const innerRadius = outerRadius * 0.61;

    const dark =
      document.documentElement.getAttribute("data-theme") === "dark";

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    let angle = -Math.PI / 2;

    MODE_SHARES.forEach(share => {
      const slice =
        share.pct / 100 * Math.PI * 2;

      ctx.beginPath();
      ctx.moveTo(centerX, centerY);

      ctx.arc(
        centerX,
        centerY,
        outerRadius,
        angle,
        angle + slice
      );

      ctx.closePath();
      ctx.fillStyle = share.color;
      ctx.fill();

      angle += slice;
    });

    // Doughnut centre.
    ctx.beginPath();

    ctx.arc(
      centerX,
      centerY,
      innerRadius,
      0,
      Math.PI * 2
    );

    ctx.fillStyle = dark ? "#111827" : "#ffffff";
    ctx.fill();

    ctx.fillStyle = dark ? "#f1f5f9" : "#0f172a";
    ctx.font = "bold 16px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillText("100%", centerX, centerY - 7);

    ctx.font = "11px system-ui, sans-serif";
    ctx.fillStyle = dark ? "#94a3b8" : "#475569";

    ctx.fillText(
      "Demo Share",
      centerX,
      centerY + 12
    );

    // Legend.
    legend.innerHTML = MODE_SHARES.map(share => `
      <div class="mode-share-row">
        <div style="
          display:flex;
          justify-content:space-between;
          font-size:0.88rem;
        ">
          <span>
            <i class="dot" style="
              display:inline-block;
              width:10px;
              height:10px;
              border-radius:50%;
              background:${share.color};
              margin-right:6px;
            "></i>

            <strong>${escapeHTML(share.label)}</strong>
          </span>

          <span>${share.pct}%</span>
        </div>

        <div class="crowd-bar-track" style="
          width:100%;
          height:8px;
          margin:0;
        ">
          <div class="crowd-bar-fill" style="
            width:${share.pct}%;
            background:${share.color};
          "></div>
        </div>
      </div>
    `).join("");
  }

  // ---------------------------------------
  // CSV EXPORT
  // ---------------------------------------

  function exportCsvReport() {
    const rows = [
      [
        "Line ID",
        "Line Name",
        "Mode",
        "Headway (min)",
        "Avg Crowd (%)",
        "Max Delay (min)",
        "Active Units"
      ]
    ];

    const vehicles = getVehicles();

    LINES.forEach(line => {
      const units = vehicles.filter(
        vehicle => vehicle.lineId === line.id
      );

      const avgCrowd = averageCrowd(units);

      const maxDelay = units.length
        ? Math.max(
            ...units.map(
              vehicle => Number(vehicle.delayMin) || 0
            )
          )
        : 0;

      rows.push([
        line.id || "",
        line.name || "",
        line.modeLabel || line.mode || "",
        line.headwayMin ?? "",
        avgCrowd,
        maxDelay,
        units.length
      ]);
    });

    const csv = rows.map(row =>
      row.map(value =>
        `"${String(value).replace(/"/g, '""')}"`
      ).join(",")
    ).join("\n");

    const blob = new Blob(
      ["\uFEFF" + csv],
      { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download =
      `metropulse-fleet-report-${activeDataset}.csv`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);

    window.MetroPulseApp?.showToast?.(
      "Exported simulated transit analytics CSV report."
    );
  }

  // ---------------------------------------
  // REFRESH ALL ANALYTICS
  // ---------------------------------------

  function refresh() {
    updateKPIs();
    renderNewOverview();
    drawChart();
    drawModeShareChart();
    renderAlerts();
    renderLineTable();
  }

  // ---------------------------------------
  // INITIALIZE
  // ---------------------------------------

  function init() {
    if (initialized) return;

    initialized = true;

    // Dataset selection.
    document.querySelectorAll(".dataset-btn").forEach(button => {
      button.addEventListener("click", () => {
        document.querySelectorAll(".dataset-btn").forEach(item => {
          item.classList.remove("active");
        });

        button.classList.add("active");

        const selectedDataset = button.dataset.dataset;

        activeDataset = ANALYTICS_DATASETS[selectedDataset]
          ? selectedDataset
          : "today";

        hoveredBarIdx = -1;

        const hoverInfo =
          document.getElementById("chart-hover-info");

        if (hoverInfo) {
          hoverInfo.textContent =
            "Hover bars for simulated passenger counts";
        }

        refresh();
      });
    });

    // CSV export.
    const exportButton =
      document.getElementById("export-csv-btn");

    if (exportButton) {
      exportButton.addEventListener(
        "click",
        exportCsvReport
      );
    }

    // Ridership chart hover.
    const canvas =
      document.getElementById("ridership-chart");

    const hoverInfo =
      document.getElementById("chart-hover-info");

    if (canvas) {
      canvas.addEventListener("mousemove", event => {
        const rect = canvas.getBoundingClientRect();

        if (!rect.width) return;

        const mouseX =
          (event.clientX - rect.left) *
          canvas.width / rect.width;

        const hit = barHitBoxes.find(
          bar =>
            mouseX >= bar.x &&
            mouseX <= bar.x + bar.w
        );

        if (hit && hit.idx !== hoveredBarIdx) {
          hoveredBarIdx = hit.idx;

          drawChart();

          if (hoverInfo) {
            hoverInfo.textContent =
              `${hit.data.hour}: ${formatNumber(hit.data.riders)} passengers (demo)`;
          }
        }
      });

      canvas.addEventListener("mouseleave", () => {
        hoveredBarIdx = -1;

        drawChart();

        if (hoverInfo) {
          hoverInfo.textContent =
            "Hover bars for simulated passenger counts";
        }
      });
    }

    // Initial dashboard rendering.
    refresh();

    // Redraw charts after browser resizing.
    window.addEventListener("resize", () => {
      drawChart();
      drawModeShareChart();
    });

    console.log("MetroPulse Analytics initialized.");
  }

  // ---------------------------------------
  // PUBLIC API
  // ---------------------------------------

  return {
    init,
    refresh
  };

})();

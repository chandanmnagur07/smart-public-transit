
/**
 * MetroPulse — Digital Ticket, Wallet & QR System
 *
 * Features:
 * - QR code generation and image display
 * - QR library CDN fallbacks
 * - Single tickets and travel passes
 * - Wallet and passenger discounts
 * - Ticket expiry and history
 * - Ticket validation
 * - PNG QR download
 * - Eco reward points
 *
 * Tickets and wallet transactions are local project features.
 * They are not connected to actual transit operators or payments.
 */

window.MetroPulseTicketing = (() => {
  "use strict";

  const DATA = window.MetroPulseData;

  const STATIONS = DATA?.STATIONS || [];
  const PRODUCTS = DATA?.TICKET_PRODUCTS || {};
  const DISCOUNTS = DATA?.TIER_DISCOUNTS || {};

  const WALLET_KEY = "metropulse_wallet_v1";
  const TICKETS_KEY = "metropulse_tickets_v1";
  const ECO_KEY = "metropulse_eco_v1";

  const TOPUP_AMOUNT = 100;
  const QR_SIZE = 520;

  let walletBalance = 25;
  let ecoPoints = 120;
  let tickets = [];
  let activeTicketId = null;
  let initialized = false;
  let qrGenerationToken = 0;
  let qrLibraryPromise = null;

  const $ = id => document.getElementById(id);

  // ---------------------------------------------
  // HELPERS
  // ---------------------------------------------

  function money(value) {
    return `\u20B9${Number(value || 0).toFixed(2)}`;
  }

  function notify(message) {
    if (window.MetroPulseApp?.showToast) {
      window.MetroPulseApp.showToast(message);
    } else {
      console.log(message);
    }
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function formatDate(timestamp) {
    const date = new Date(Number(timestamp));

    return Number.isNaN(date.getTime())
      ? "Not available"
      : date.toLocaleString();
  }

  function createTicketId() {
    return `MP-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  }

  // ---------------------------------------------
  // PRODUCTS AND PRICING
  // ---------------------------------------------

  function getProduct(id) {
    return PRODUCTS[id] || null;
  }

  function getProductName(id) {
    return getProduct(id)?.label || id || "Ticket";
  }

  function getBasePrice(id) {
    return Number(getProduct(id)?.basePrice || 0);
  }

  function getMultiplier(tier) {
    return Number(DISCOUNTS[tier]?.multiplier ?? 1);
  }

  function calculatePrice(productId, tier) {
    const base = getBasePrice(productId);

    const multiplier = Math.max(
      0,
      Math.min(1, getMultiplier(tier))
    );

    return Number((base * multiplier).toFixed(2));
  }

  function isSingle(id) {
    return id === "single";
  }

  function getExpiry(id) {
    const hours = Number(
      getProduct(id)?.validityHours || 1
    );

    return Date.now() + hours * 60 * 60 * 1000;
  }

  // ---------------------------------------------
  // QR LIBRARY LOADER
  // ---------------------------------------------

  function isQRCodeAvailable() {
    return Boolean(
      window.QRCode &&
      typeof window.QRCode.toCanvas === "function"
    );
  }

  function loadOneQRCodeSource(url) {
    return new Promise(resolve => {
      const script = document.createElement("script");

      let completed = false;

      const finish = success => {
        if (completed) return;

        completed = true;
        clearTimeout(timeout);

        script.onload = null;
        script.onerror = null;

        if (!success) {
          script.remove();
        }

        resolve(success);
      };

      const timeout = setTimeout(() => {
        console.warn("QR library loading timed out:", url);
        finish(false);
      }, 12000);

      script.src = url;
      script.async = true;
      script.crossOrigin = "anonymous";

      script.onload = () => {
        if (isQRCodeAvailable()) {
          console.log("QR library loaded:", url);
          finish(true);
        } else {
          console.warn(
            "QR library loaded without the expected API:",
            url
          );

          finish(false);
        }
      };

      script.onerror = () => {
        console.warn("QR library could not load:", url);
        finish(false);
      };

      document.head.appendChild(script);
    });
  }

  async function loadQRCodeLibrary() {
    if (isQRCodeAvailable()) {
      return true;
    }

    if (qrLibraryPromise) {
      return qrLibraryPromise;
    }

    const sources = [
      "https://cdn.jsdelivr.net/npm/qrcode@1.5.4/build/qrcode.js",
      "https://unpkg.com/qrcode@1.5.4/build/qrcode.js",
      "https://cdn.jsdelivr.net/npm/qrcode@1.5.4/build/qrcode.min.js",
      "https://unpkg.com/qrcode@1.5.4/build/qrcode.min.js"
    ];

    qrLibraryPromise = (async () => {
      for (const url of sources) {
        if (isQRCodeAvailable()) {
          return true;
        }

        const loaded = await loadOneQRCodeSource(url);

        if (loaded && isQRCodeAvailable()) {
          return true;
        }
      }

      return isQRCodeAvailable();
    })();

    const result = await qrLibraryPromise;

    if (!result) {
      qrLibraryPromise = null;
    }

    return result;
  }

  // ---------------------------------------------
  // LOCAL STORAGE
  // ---------------------------------------------

  function loadStorage() {
    try {
      const wallet = localStorage.getItem(WALLET_KEY);
      const savedTickets = localStorage.getItem(TICKETS_KEY);
      const savedEco = localStorage.getItem(ECO_KEY);

      if (wallet !== null) {
        walletBalance = Math.max(0, Number(wallet) || 0);
      }

      if (savedEco !== null) {
        ecoPoints = Math.max(0, Number(savedEco) || 0);
      }

      if (savedTickets) {
        const parsed = JSON.parse(savedTickets);

        tickets = Array.isArray(parsed)
          ? parsed.filter(ticket => ticket && ticket.id)
          : [];
      }
    } catch (error) {
      console.error("Storage loading error:", error);
    }
  }

  function saveStorage() {
    try {
      localStorage.setItem(
        WALLET_KEY,
        String(walletBalance)
      );

      localStorage.setItem(
        TICKETS_KEY,
        JSON.stringify(tickets)
      );

      localStorage.setItem(
        ECO_KEY,
        String(ecoPoints)
      );
    } catch (error) {
      console.error("Storage saving error:", error);
      notify("Unable to save ticket information.");
    }
  }

  // ---------------------------------------------
  // STATIONS
  // ---------------------------------------------

  function getStation(id) {
    if (!id) return null;

    if (typeof DATA?.getStation === "function") {
      const station = DATA.getStation(id);

      if (station) return station;
    }

    return STATIONS.find(
      station => String(station.id) === String(id)
    ) || null;
  }

  function stationName(id) {
    const station = getStation(id);

    if (!station) return "Unknown Station";

    return (
      station.name ||
      station.label ||
      station.stationName ||
      String(id)
    );
  }

  function populateStations(select) {
    if (!select) return;

    select.innerHTML = "";

    const placeholder = document.createElement("option");

    placeholder.value = "";
    placeholder.textContent = "Select Station";
    placeholder.selected = true;

    select.appendChild(placeholder);

    if (!Array.isArray(STATIONS) || STATIONS.length === 0) {
      const option = document.createElement("option");

      option.value = "";
      option.textContent = "No stations available";
      option.disabled = true;

      select.appendChild(option);

      console.warn("MetroPulse: No stations found.");
      return;
    }

    STATIONS.forEach(station => {
      if (!station || !station.id) return;

      const option = document.createElement("option");

      option.value = station.id;

      option.textContent =
        station.name ||
        station.label ||
        station.stationName ||
        station.id;

      select.appendChild(option);
    });

    console.log(
      `MetroPulse: Populated ${select.options.length - 1} stations in ${select.id}.`
    );
  }

  // ---------------------------------------------
  // PRICE PREVIEW
  // ---------------------------------------------

  function updatePricePreview() {
    const product = $("ticket-product");
    const tier = $("ticket-tier");

    if (!product || !tier) return;

    const amount = calculatePrice(
      product.value,
      tier.value
    );

    const preview = $("ticket-price-preview");
    const tripFields = $("single-trip-fields");
    const total = $("total-payable");

    if (preview) {
      preview.textContent = money(amount);
    }

    if (total) {
      total.textContent = money(amount);
    }

    if (tripFields) {
      tripFields.hidden = !isSingle(product.value);
    }
  }

  // ---------------------------------------------
  // WALLET
  // ---------------------------------------------

  function updateWalletUI() {
    const values = [
      ["wallet-balance-display", money(walletBalance)],
      ["strip-wallet-balance", money(walletBalance)],
      ["eco-points-display", `${ecoPoints} pts`],
      ["strip-eco-points", `${ecoPoints} pts`]
    ];

    values.forEach(([id, value]) => {
      const element = $(id);

      if (element) {
        element.textContent = value;
      }
    });

    renderTicketList();
  }

  // ---------------------------------------------
  // TICKET STATUS
  // ---------------------------------------------

  function ticketStatus(ticket) {
    if (!ticket) return "UNKNOWN";

    const savedStatus = String(
      ticket.status || "VALID"
    ).toUpperCase();

    if (savedStatus === "USED") return "USED";
    if (savedStatus === "EXPIRED") return "EXPIRED";

    if (
      !Number.isFinite(Number(ticket.expiresAt)) ||
      Date.now() > Number(ticket.expiresAt)
    ) {
      return "EXPIRED";
    }

    return "VALID";
  }

  // ---------------------------------------------
  // QR PAYLOAD
  // ---------------------------------------------

  function createQRPayload(ticket) {
    return JSON.stringify({
      application: "MetroPulse",
      type: "TICKET",
      ticketId: ticket.id,
      passenger: ticket.passengerName,
      ticketType: getProductName(ticket.productId),
      passengerTier: ticket.tier,

      from: isSingle(ticket.productId)
        ? stationName(ticket.fromId)
        : "Not applicable",

      to: isSingle(ticket.productId)
        ? stationName(ticket.toId)
        : "Not applicable",

      amountPaid: money(ticket.price),
      currency: "INR",
      issuedAt: formatDate(ticket.createdAt),
      validUntil: formatDate(ticket.expiresAt),
      status: ticketStatus(ticket)
    });
  }

  // ---------------------------------------------
  // QR DISPLAY
  // ---------------------------------------------

  function clearQR() {
    qrGenerationToken++;

    const canvas = $("qr-canvas");
    const image = $("qr-image");
    const placeholder = $("qr-placeholder");

    if (canvas) {
      const ctx = canvas.getContext("2d");

      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }

      canvas.style.display = "none";
    }

    if (image) {
      image.hidden = true;
      image.removeAttribute("src");
    }

    if (placeholder) {
      placeholder.hidden = false;
    }
  }

  function showQRImage(dataURL) {
    const image = $("qr-image");
    const placeholder = $("qr-placeholder");

    if (!image) {
      console.error("Missing HTML element: qr-image");
      return false;
    }

    image.onload = () => {
      image.hidden = false;

      if (placeholder) {
        placeholder.hidden = true;
      }
    };

    image.onerror = () => {
      image.hidden = true;

      if (placeholder) {
        placeholder.hidden = false;
        placeholder.textContent = "Unable to display QR image.";
      }
    };

    image.src = dataURL;

    return true;
  }

  function showQRError(message) {
    const meta = $("qr-ticket-meta");

    if (!meta) return;

    const error = document.createElement("p");

    error.className = "text-danger";
    error.textContent = message;

    meta.appendChild(error);
  }

  // ---------------------------------------------
  // QR GENERATION
  // ---------------------------------------------

  async function drawQR(ticket) {
    const canvas = $("qr-canvas");

    if (!canvas) {
      console.error("Missing HTML element: qr-canvas");
      return false;
    }

    clearQR();

    const token = ++qrGenerationToken;

    canvas.width = QR_SIZE;
    canvas.height = QR_SIZE;

    const libraryReady = await loadQRCodeLibrary();

    if (token !== qrGenerationToken) {
      return false;
    }

    if (!libraryReady || !isQRCodeAvailable()) {
      console.error(
        "QRCode.js could not be loaded from the available CDN sources."
      );

      showQRError(
        "QR library could not load. Check your internet connection and refresh the page."
      );

      return false;
    }

    try {
      await window.QRCode.toCanvas(
        canvas,
        createQRPayload(ticket),
        {
          width: QR_SIZE,
          margin: 4,
          errorCorrectionLevel: "H",
          color: {
            dark: "#111827",
            light: "#ffffff"
          }
        }
      );

      if (token !== qrGenerationToken) {
        return false;
      }

      const imageData = canvas.toDataURL("image/png");

      const imageDisplayed = showQRImage(imageData);

      if (!imageDisplayed) {
        return false;
      }

      console.log(
        "MetroPulse QR generated successfully:",
        ticket.id
      );

      return true;

    } catch (error) {
      console.error("QR generation failed:", error);

      if (token === qrGenerationToken) {
        clearQR();

        showQRError(
          "QR generation failed. Please refresh the page and try again."
        );
      }

      return false;
    }
  }

  // ---------------------------------------------
  // ACTIVE TICKET
  // ---------------------------------------------

  async function renderActiveTicket() {
    const ticket = tickets.find(
      item => item.id === activeTicketId
    );

    const meta = $("qr-ticket-meta");
    const badge = $("qr-status-badge");
    const validate = $("validate-gate-btn");
    const download = $("download-qr-btn");

    if (!ticket) {
      clearQR();

      if (meta) {
        meta.textContent =
          "Generate a ticket to view its QR code.";
      }

      if (badge) {
        badge.textContent = "No Ticket";
      }

      if (validate) validate.disabled = true;
      if (download) download.disabled = true;

      return;
    }

    const status = ticketStatus(ticket);

    if (badge) {
      badge.textContent = status;
    }

    if (validate) {
      validate.disabled = status !== "VALID";
    }

    if (download) {
      download.disabled = true;
    }

    if (meta) {
      const journey = isSingle(ticket.productId)
        ? `
          <p><strong>From:</strong> ${escapeHTML(stationName(ticket.fromId))}</p>
          <p><strong>To:</strong> ${escapeHTML(stationName(ticket.toId))}</p>
        `
        : "";

      meta.innerHTML = `
        <div class="qr-ticket-information">
          <h4>MetroPulse Ticket</h4>

          <p>
            <strong>Ticket ID:</strong>
            ${escapeHTML(ticket.id)}
          </p>

          <p>
            <strong>Type:</strong>
            ${escapeHTML(getProductName(ticket.productId))}
          </p>

          ${journey}

          <p>
            <strong>Passenger:</strong>
            ${escapeHTML(ticket.passengerName)}
          </p>

          <p>
            <strong>Passenger Category:</strong>
            ${escapeHTML(ticket.tier)}
          </p>

          <p>
            <strong>Amount:</strong>
            ${money(ticket.price)}
          </p>

          <p>
            <strong>Status:</strong>
            ${status}
          </p>

          <p>
            <strong>Issued:</strong>
            ${escapeHTML(formatDate(ticket.createdAt))}
          </p>

          <p>
            <strong>Valid Until:</strong>
            ${escapeHTML(formatDate(ticket.expiresAt))}
          </p>
        </div>
      `;
    }

    const qrReady = await drawQR(ticket);

    if (activeTicketId !== ticket.id) {
      return;
    }

    if (download) {
      download.disabled = !qrReady;
    }
  }

  // ---------------------------------------------
  // TICKET HISTORY
  // ---------------------------------------------

  function renderTicketList() {
    const list = $("ticket-list");

    if (!list) return;

    if (!tickets.length) {
      list.innerHTML = `
        <p class="muted">
          No tickets have been issued yet.
        </p>
      `;

      return;
    }

    list.innerHTML = tickets.slice().reverse().map(ticket => `
      <div class="ticket-list-item">
        <div>
          <strong>${escapeHTML(ticket.id)}</strong>

          <p>
            ${escapeHTML(getProductName(ticket.productId))}
          </p>

          <small>
            ${ticketStatus(ticket)} • ${money(ticket.price)}
          </small>
        </div>

        <button
          type="button"
          class="btn btn-secondary btn-sm"
          data-view-ticket="${escapeHTML(ticket.id)}">
          View Ticket
        </button>
      </div>
    `).join("");
  }

  // ---------------------------------------------
  // PURCHASE TICKET
  // ---------------------------------------------

  async function purchaseTicket(event) {
    event.preventDefault();

    const productId = $("ticket-product")?.value;
    const tier = $("ticket-tier")?.value || "regular";

    const passengerName =
      $("passenger-name")?.value.trim() || "";

    const fromId = $("ticket-from")?.value || "";
    const toId = $("ticket-to")?.value || "";

    if (!getProduct(productId)) {
      notify("Please select a valid ticket or pass.");
      return;
    }

    if (!passengerName) {
      notify("Please enter the passenger name.");
      $("passenger-name")?.focus();
      return;
    }

    if (isSingle(productId)) {
      if (!fromId || !toId) {
        notify(
          "Please select your starting and destination stations."
        );
        return;
      }

      if (fromId === toId) {
        notify(
          "Please select two different stations."
        );
        return;
      }

      if (!getStation(fromId) || !getStation(toId)) {
        notify("Please select valid stations.");
        return;
      }
    }

    const price = calculatePrice(productId, tier);

    if (walletBalance < price) {
      notify(
        `Insufficient wallet balance. Add ${money(TOPUP_AMOUNT)} to continue.`
      );
      return;
    }

    const now = Date.now();

    const ticket = {
      id: createTicketId(),
      productId,

      fromId: isSingle(productId) ? fromId : "",
      toId: isSingle(productId) ? toId : "",

      tier,
      passengerName,
      price,

      createdAt: now,
      expiresAt: getExpiry(productId),

      status: "VALID"
    };

    walletBalance = Number(
      (walletBalance - price).toFixed(2)
    );

    tickets.push(ticket);
    activeTicketId = ticket.id;
    ecoPoints += 10;

    saveStorage();
    updateWalletUI();

    notify("Ticket created. Generating your QR image...");

    await renderActiveTicket();

    if (activeTicketId === ticket.id) {
      const image = $("qr-image");

      if (image && !image.hidden && image.src) {
        notify("Your ticket and QR image are ready.");
      } else {
        notify(
          "Ticket created, but QR generation failed. Please check the QR message."
        );
      }
    }
  }

  // ---------------------------------------------
  // WALLET TOP-UP
  // ---------------------------------------------

  function topUpWallet() {
    walletBalance = Number(
      (walletBalance + TOPUP_AMOUNT).toFixed(2)
    );

    saveStorage();
    updateWalletUI();

    notify(`${money(TOPUP_AMOUNT)} added to your wallet.`);
  }

  // ---------------------------------------------
  // TICKET VALIDATION
  // ---------------------------------------------

  async function validateActiveTicket() {
    const ticket = tickets.find(
      item => item.id === activeTicketId
    );

    if (!ticket) {
      notify("Please select a ticket first.");
      return;
    }

    const status = ticketStatus(ticket);

    if (status !== "VALID") {
      notify(
        `Ticket cannot be validated. Status: ${status}`
      );

      await renderActiveTicket();
      return;
    }

    ticket.status = "USED";

    saveStorage();
    updateWalletUI();

    await renderActiveTicket();

    notify("Ticket validation completed in MetroPulse.");
  }

  // ---------------------------------------------
  // DOWNLOAD QR IMAGE
  // ---------------------------------------------

  function downloadQR() {
    const image = $("qr-image");

    if (!image || image.hidden || !image.src || !activeTicketId) {
      notify("Please generate a ticket first.");
      return;
    }

    const ticket = tickets.find(
      item => item.id === activeTicketId
    );

    if (!ticket) {
      notify("Ticket not found.");
      return;
    }

    try {
      const link = document.createElement("a");

      link.download = `MetroPulse-${ticket.id}.png`;
      link.href = image.src;

      document.body.appendChild(link);
      link.click();
      link.remove();

      notify(
        "QR image downloaded. Check your Downloads folder."
      );

    } catch (error) {
      console.error("QR download error:", error);
      notify("Unable to download the QR image.");
    }
  }

  // ---------------------------------------------
  // CLEAR USED TICKETS
  // ---------------------------------------------

  async function clearUsedTickets() {
    const before = tickets.length;

    tickets = tickets.filter(
      ticket => ticketStatus(ticket) !== "USED"
    );

    if (tickets.length === before) {
      notify("There are no used tickets to clear.");
      return;
    }

    if (!tickets.some(ticket => ticket.id === activeTicketId)) {
      activeTicketId = tickets.length
        ? tickets[tickets.length - 1].id
        : null;
    }

    saveStorage();
    updateWalletUI();

    await renderActiveTicket();

    notify("Used tickets cleared.");
  }

  // ---------------------------------------------
  // ROUTE PLANNER INTEGRATION
  // ---------------------------------------------

  function prefillTicket(fromId, toId, tier) {
    const from = $("ticket-from");
    const to = $("ticket-to");
    const passengerTier = $("ticket-tier");

    if (from) from.value = fromId;
    if (to) to.value = toId;

    if (passengerTier && tier) {
      passengerTier.value = tier;
    }

    updatePricePreview();
  }

  // ---------------------------------------------
  // EVENT LISTENERS
  // ---------------------------------------------

  function attachEvents() {
    $("ticket-product")?.addEventListener(
      "change",
      updatePricePreview
    );

    $("ticket-tier")?.addEventListener(
      "change",
      updatePricePreview
    );

    $("ticket-from")?.addEventListener(
      "change",
      updatePricePreview
    );

    $("ticket-to")?.addEventListener(
      "change",
      updatePricePreview
    );

    $("ticket-form")?.addEventListener(
      "submit",
      purchaseTicket
    );

    $("topup-btn")?.addEventListener(
      "click",
      topUpWallet
    );

    $("validate-gate-btn")?.addEventListener(
      "click",
      validateActiveTicket
    );

    $("download-qr-btn")?.addEventListener(
      "click",
      downloadQR
    );

    $("clear-used-btn")?.addEventListener(
      "click",
      clearUsedTickets
    );

    $("ticket-list")?.addEventListener("click", event => {
      const button = event.target.closest(
        "[data-view-ticket]"
      );

      if (!button) return;

      const ticketId = button.dataset.viewTicket;

      if (!tickets.some(ticket => ticket.id === ticketId)) {
        return;
      }

      activeTicketId = ticketId;

      renderActiveTicket();
    });
  }

  // ---------------------------------------------
  // INITIALIZATION
  // ---------------------------------------------

  function init() {
    if (initialized) return;

    initialized = true;

    loadStorage();

    populateStations($("ticket-from"));
    populateStations($("ticket-to"));

    attachEvents();

    updatePricePreview();
    updateWalletUI();

    if (tickets.length) {
      activeTicketId = tickets[tickets.length - 1].id;
      renderActiveTicket();
    } else {
      clearQR();
    }

    console.log(
      "MetroPulse Ticket & QR initialized successfully."
    );
  }

  // ---------------------------------------------
  // PUBLIC API
  // ---------------------------------------------

  return {
    init,
    prefillTicket,

    validateTicket: ticketId => {
      activeTicketId = ticketId;
      validateActiveTicket();
    },

    updateWalletUI,

    getWalletBalance: () => walletBalance,

    getTickets: () => tickets,

    getEcoPoints: () => ecoPoints
  };

})();


window.MetroPulseTicketing = (() => {
  "use strict";

  const DATA = window.MetroPulseData;
  const STATIONS = DATA?.STATIONS || [];
  const PRODUCTS = DATA?.TICKET_PRODUCTS || {};
  const DISCOUNTS = DATA?.TIER_DISCOUNTS || {};

  const API_BASE = ["localhost", "127.0.0.1"].includes(location.hostname) || location.protocol === "file:"
    ? "http://localhost:5000/api"
    : "https://smart-public-transit-api.onrender.com/api";

  const TOPUP_AMOUNT = 100;
  const QR_SIZE = 520;

  let walletBalance = 0;
  let ecoPoints = 0;
  let tickets = [];
  let activeTicketId = null;
  let initialized = false;
  let loading = false;
  let qrGenerationToken = 0;
  let qrLibraryPromise = null;
  let authListener = null;
  let currentUid = null;
  let accountLoadToken = 0;

  const $ = id => document.getElementById(id);

  function money(value) {
    return `₹${Number(value || 0).toFixed(2)}`;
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
    return Number.isNaN(date.getTime()) ? "Not available" : date.toLocaleString();
  }

  function getProduct(id) {
    return PRODUCTS[id] || null;
  }

  function getProductName(id) {
    return getProduct(id)?.label || id || "Ticket";
  }

  function isSingle(id) {
    return id === "single";
  }

  function calculatePrice(productId, tier) {
    const base = Number(getProduct(productId)?.basePrice || 0);
    const multiplier = Number(DISCOUNTS[tier]?.multiplier ?? 1);
    return Number((base * Math.max(0, Math.min(1, multiplier))).toFixed(2));
  }

  function getStation(id) {
    if (!id) return null;
    return DATA?.getStation?.(id) || STATIONS.find(station => station.id === id) || null;
  }

  function stationName(id) {
    return getStation(id)?.name || "Unknown Station";
  }

  function getFirebaseAuth() {
    return window.metroPulseFirebaseAuth ||
      (window.firebase?.auth ? window.firebase.auth() : null);
  }

  async function apiRequest(path, options = {}) {
    const auth = getFirebaseAuth();
    const user = auth?.currentUser;

    if (!user) {
      throw new Error("Please sign in to access your tickets and wallet.");
    }

    const requestedUid = user.uid;
    const token = await user.getIdToken();

    if (getFirebaseAuth()?.currentUser?.uid !== requestedUid) {
      throw new Error("Your account changed. Please try again.");
    }

    const response = await fetch(`${API_BASE}/tickets${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(options.headers || {})
      }
    });

    if (getFirebaseAuth()?.currentUser?.uid !== requestedUid) {
      throw new Error("Your account changed. Please try again.");
    }

    let data;

    try {
      data = await response.json();
    } catch {
      throw new Error("The server returned an invalid response.");
    }

    if (!response.ok || !data.success) {
      throw new Error(data.message || "The request could not be completed.");
    }

    return data;
  }

  function populateStations(select) {
    if (!select) return;

    select.innerHTML = "";

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Select Station";
    placeholder.selected = true;
    select.appendChild(placeholder);

    STATIONS.forEach(station => {
      if (!station?.id) return;

      const option = document.createElement("option");
      option.value = station.id;
      option.textContent = station.name || station.id;
      select.appendChild(option);
    });
  }

  function updatePricePreview() {
    const product = $("ticket-product");
    const tier = $("ticket-tier");

    if (!product || !tier) return;

    const amount = calculatePrice(product.value, tier.value);

    if ($("ticket-price-preview")) {
      $("ticket-price-preview").textContent = money(amount);
    }

    if ($("total-payable")) {
      $("total-payable").textContent = money(amount);
    }

    if ($("single-trip-fields")) {
      $("single-trip-fields").hidden = !isSingle(product.value);
    }
  }

  function ticketStatus(ticket) {
    if (!ticket) return "UNKNOWN";

    const status = String(ticket.status || "VALID").toUpperCase();

    if (status === "USED" || status === "EXPIRED") return status;

    if (
      !Number.isFinite(Number(ticket.expiresAt)) ||
      Date.now() >= Number(ticket.expiresAt)
    ) {
      return "EXPIRED";
    }

    return "VALID";
  }

  function updateWalletUI() {
    const values = [
      ["wallet-balance-display", money(walletBalance)],
      ["strip-wallet-balance", money(walletBalance)],
      ["eco-points-display", `${ecoPoints} pts`],
      ["strip-eco-points", `${ecoPoints} pts`]
    ];

    values.forEach(([id, value]) => {
      if ($(id)) $(id).textContent = value;
    });

    renderTicketList();
  }

  function clearQR() {
    qrGenerationToken++;

    const canvas = $("qr-canvas");
    const image = $("qr-image");
    const placeholder = $("qr-placeholder");

    if (canvas) {
      const context = canvas.getContext("2d");
      if (context) context.clearRect(0, 0, canvas.width, canvas.height);
      canvas.style.display = "none";
    }

    if (image) {
      image.hidden = true;
      image.removeAttribute("src");
    }

    if (placeholder) {
      placeholder.hidden = false;
      placeholder.textContent = "Your ticket QR code will appear here.";
    }
  }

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
        if (!success) script.remove();
        resolve(success);
      };

      const timeout = setTimeout(() => finish(false), 12000);

      script.src = url;
      script.async = true;
      script.crossOrigin = "anonymous";
      script.onload = () => finish(isQRCodeAvailable());
      script.onerror = () => finish(false);

      document.head.appendChild(script);
    });
  }

  async function loadQRCodeLibrary() {
    if (isQRCodeAvailable()) return true;
    if (qrLibraryPromise) return qrLibraryPromise;

    const sources = [
      "https://cdn.jsdelivr.net/npm/qrcode@1.5.4/build/qrcode.js",
      "https://unpkg.com/qrcode@1.5.4/build/qrcode.js",
      "https://cdn.jsdelivr.net/npm/qrcode@1.5.4/build/qrcode.min.js",
      "https://unpkg.com/qrcode@1.5.4/build/qrcode.min.js"
    ];

    qrLibraryPromise = (async () => {
      for (const url of sources) {
        if (isQRCodeAvailable()) return true;
        if (await loadOneQRCodeSource(url)) return true;
      }

      return isQRCodeAvailable();
    })();

    const result = await qrLibraryPromise;

    if (!result) qrLibraryPromise = null;

    return result;
  }

  function createQRPayload(ticket) {
    return JSON.stringify({
      application: "MetroPulse",
      type: "DEMONSTRATION_TICKET",
      ticketId: ticket.id,
      productId: ticket.productId,
      passenger: ticket.passengerName,
      passengerTier: ticket.tier,
      from: isSingle(ticket.productId) ? stationName(ticket.fromId) : "Not applicable",
      to: isSingle(ticket.productId) ? stationName(ticket.toId) : "Not applicable",
      amountPaid: money(ticket.price),
      currency: "INR",
      issuedAt: formatDate(ticket.createdAt),
      validUntil: formatDate(ticket.expiresAt),
      status: ticketStatus(ticket)
    });
  }

  function showQRError(message) {
    const meta = $("qr-ticket-meta");
    if (!meta) return;

    const error = document.createElement("p");
    error.className = "text-danger";
    error.textContent = message;
    meta.appendChild(error);
  }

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

    const ready = await loadQRCodeLibrary();

    if (token !== qrGenerationToken) return false;

    if (!ready || !isQRCodeAvailable()) {
      showQRError("QR library could not load. Check your internet connection.");
      return false;
    }

    try {
      await window.QRCode.toCanvas(canvas, createQRPayload(ticket), {
        width: QR_SIZE,
        margin: 4,
        errorCorrectionLevel: "H",
        color: {
          dark: "#111827",
          light: "#ffffff"
        }
      });

      if (token !== qrGenerationToken) return false;

      const image = $("qr-image");
      const placeholder = $("qr-placeholder");

      if (!image) return false;

      image.onload = () => {
        if (token !== qrGenerationToken) return;
        image.hidden = false;
        if (placeholder) placeholder.hidden = true;
      };

      image.onerror = () => {
        if (token !== qrGenerationToken) return;
        image.hidden = true;

        if (placeholder) {
          placeholder.hidden = false;
          placeholder.textContent = "Unable to display QR image.";
        }
      };

      image.src = canvas.toDataURL("image/png");
      return true;
    } catch (error) {
      console.error("QR generation failed:", error);

      if (token === qrGenerationToken) {
        clearQR();
        showQRError("QR generation failed. Please try again.");
      }

      return false;
    }
  }

  async function renderActiveTicket() {
    const ticket = tickets.find(item => item.id === activeTicketId);
    const meta = $("qr-ticket-meta");
    const badge = $("qr-status-badge");
    const validate = $("validate-gate-btn");
    const download = $("download-qr-btn");

    if (!ticket) {
      clearQR();

      if (meta) meta.textContent = "Generate a ticket to view its QR code.";
      if (badge) badge.textContent = "No Ticket";
      if (validate) validate.disabled = true;
      if (download) download.disabled = true;

      return;
    }

    const status = ticketStatus(ticket);

    if (badge) badge.textContent = status;
    if (validate) validate.disabled = status !== "VALID" || loading;
    if (download) download.disabled = true;

    if (meta) {
      const journey = isSingle(ticket.productId)
        ? `<p><strong>From:</strong> ${escapeHTML(stationName(ticket.fromId))}</p>
           <p><strong>To:</strong> ${escapeHTML(stationName(ticket.toId))}</p>`
        : "";

      meta.innerHTML = `
        <div class="qr-ticket-information">
          <h4>MetroPulse Ticket</h4>
          <p><strong>Ticket ID:</strong> ${escapeHTML(ticket.id)}</p>
          <p><strong>Type:</strong> ${escapeHTML(ticket.productName || getProductName(ticket.productId))}</p>
          ${journey}
          <p><strong>Passenger:</strong> ${escapeHTML(ticket.passengerName)}</p>
          <p><strong>Passenger Category:</strong> ${escapeHTML(ticket.tierLabel || ticket.tier)}</p>
          <p><strong>Amount:</strong> ${money(ticket.price)}</p>
          <p><strong>Status:</strong> ${status}</p>
          <p><strong>Issued:</strong> ${escapeHTML(formatDate(ticket.createdAt))}</p>
          <p><strong>Valid Until:</strong> ${escapeHTML(formatDate(ticket.expiresAt))}</p>
          <p class="muted">Demonstration ticket only. Not valid for official transit gates.</p>
        </div>
      `;
    }

    const qrReady = await drawQR(ticket);

    if (activeTicketId !== ticket.id) return;

    if (download) download.disabled = !qrReady;
  }

  function renderTicketList() {
    const list = $("ticket-list");
    if (!list) return;

    if (!tickets.length) {
      list.innerHTML = `<p class="muted">No tickets have been issued yet.</p>`;
      return;
    }

    list.innerHTML = tickets.map(ticket => `
      <div class="ticket-list-item">
        <div>
          <strong>${escapeHTML(ticket.id)}</strong>
          <p>${escapeHTML(ticket.productName || getProductName(ticket.productId))}</p>
          <small>${ticketStatus(ticket)} • ${money(ticket.price)}</small>
        </div>
        <button type="button"
          class="btn btn-secondary btn-sm"
          data-view-ticket="${escapeHTML(ticket.id)}">
          View Ticket
        </button>
      </div>
    `).join("");
  }

  function clearAccountData() {
    accountLoadToken++;
    walletBalance = 0;
    ecoPoints = 0;
    tickets = [];
    activeTicketId = null;
    currentUid = null;
    loading = false;

    updateWalletUI();
    renderActiveTicket();
  }

  async function loadAccountData() {
    const auth = getFirebaseAuth();
    const user = auth?.currentUser;

    if (!user) {
      clearAccountData();
      return;
    }

    const requestedUid = user.uid;
    const requestToken = ++accountLoadToken;

    loading = true;

    try {
      const data = await apiRequest("");

      if (
        requestToken !== accountLoadToken ||
        getFirebaseAuth()?.currentUser?.uid !== requestedUid
      ) {
        return;
      }

      currentUid = requestedUid;
      walletBalance = Number(data.wallet?.balance || 0);
      ecoPoints = Number(data.wallet?.ecoPoints || 0);
      tickets = Array.isArray(data.tickets) ? data.tickets : [];

      if (!tickets.some(ticket => ticket.id === activeTicketId)) {
        activeTicketId = tickets[0]?.id || null;
      }

      updateWalletUI();
      await renderActiveTicket();
    } catch (error) {
      if (requestToken === accountLoadToken) {
        console.error("Ticket data loading failed:", error);

        if (getFirebaseAuth()?.currentUser?.uid === requestedUid) {
          notify(error.message);
        }
      }
    } finally {
      if (requestToken === accountLoadToken) {
        loading = false;

        if ($("validate-gate-btn")) {
          $("validate-gate-btn").disabled =
            !tickets.some(ticket =>
              ticket.id === activeTicketId &&
              ticketStatus(ticket) === "VALID"
            );
        }
      }
    }
  }

  async function loadWalletOnly() {
    const data = await apiRequest("");

    walletBalance = Number(data.wallet?.balance || 0);
    ecoPoints = Number(data.wallet?.ecoPoints || 0);
    tickets = Array.isArray(data.tickets) ? data.tickets : [];

    return data;
  }

  async function purchaseTicket(event) {
    event.preventDefault();

    if (loading) return;

    const auth = getFirebaseAuth();

    if (!auth?.currentUser) {
      notify("Please sign in before purchasing a ticket.");
      return;
    }

    const productId = $("ticket-product")?.value;
    const tier = $("ticket-tier")?.value || "regular";
    const passengerName = $("passenger-name")?.value.trim() || "";
    const fromId = $("ticket-from")?.value || "";
    const toId = $("ticket-to")?.value || "";

    if (!getProduct(productId)) {
      notify("Please select a valid ticket or pass.");
      return;
    }

    if (!DISCOUNTS[tier]) {
      notify("Please select a valid passenger category.");
      return;
    }

    if (passengerName.length < 2 || passengerName.length > 60) {
      notify("Passenger name must contain 2 to 60 characters.");
      $("passenger-name")?.focus();
      return;
    }

    if (
      isSingle(productId) &&
      (!fromId || !toId || fromId === toId ||
        !getStation(fromId) || !getStation(toId))
    ) {
      notify("Please select two different valid stations.");
      return;
    }

    loading = true;

    try {
      const data = await apiRequest("", {
        method: "POST",
        body: JSON.stringify({
          productId,
          tier,
          passengerName,
          fromId: isSingle(productId) ? fromId : "",
          toId: isSingle(productId) ? toId : ""
        })
      });

      const ticket = data.ticket;

      if (!ticket?.id) {
        throw new Error("The server did not return a valid ticket.");
      }

      tickets.unshift(ticket);
      activeTicketId = ticket.id;

      await loadWalletOnly();

      if (!tickets.some(item => item.id === ticket.id)) {
        tickets.unshift(ticket);
      }

      activeTicketId = ticket.id;
      updateWalletUI();

      notify("Ticket saved to your account. Generating QR code...");
      await renderActiveTicket();

      const image = $("qr-image");

      if (image && !image.hidden && image.src) {
        notify("Your ticket and QR image are ready.");
      } else {
        notify("Ticket saved, but QR generation failed.");
      }
    } catch (error) {
      console.error("Ticket purchase failed:", error);
      notify(error.message);
    } finally {
      loading = false;

      if ($("validate-gate-btn")) {
        $("validate-gate-btn").disabled =
          !tickets.some(ticket =>
            ticket.id === activeTicketId &&
            ticketStatus(ticket) === "VALID"
          );
      }
    }
  }

  async function topUpWallet() {
    if (loading) return;

    if (!getFirebaseAuth()?.currentUser) {
      notify("Please sign in to update your wallet.");
      return;
    }

    loading = true;

    try {
      const data = await apiRequest("/topup", {
        method: "POST",
        body: JSON.stringify({})
      });

      walletBalance = Number(data.wallet?.balance || 0);
      updateWalletUI();

      notify(data.message || `${money(TOPUP_AMOUNT)} demonstration credit added.`);
    } catch (error) {
      console.error("Wallet top-up failed:", error);
      notify(error.message);
    } finally {
      loading = false;
    }
  }

  async function validateActiveTicket() {
    if (loading) return;

    const ticket = tickets.find(item => item.id === activeTicketId);

    if (!ticket) {
      notify("Please select a ticket first.");
      return;
    }

    if (ticketStatus(ticket) !== "VALID") {
      notify(`Ticket cannot be validated. Status: ${ticketStatus(ticket)}`);
      return;
    }

    loading = true;

    try {
      const data = await apiRequest(
        `/${encodeURIComponent(ticket.id)}/validate`,
        {
          method: "POST",
          body: JSON.stringify({})
        }
      );

      const updated = data.ticket;

      tickets = tickets.map(item =>
        item.id === ticket.id ? updated : item
      );

      notify(data.message || "Ticket validation completed.");
      updateWalletUI();
      await renderActiveTicket();
    } catch (error) {
      console.error("Ticket validation failed:", error);
      notify(error.message);
      await loadAccountData();
    } finally {
      loading = false;
    }
  }

  function downloadQR() {
    const image = $("qr-image");

    if (!image || image.hidden || !image.src || !activeTicketId) {
      notify("Please select a ticket with a generated QR code.");
      return;
    }

    try {
      const link = document.createElement("a");
      link.download = `MetroPulse-${activeTicketId}.png`;
      link.href = image.src;
      document.body.appendChild(link);
      link.click();
      link.remove();

      notify("QR image downloaded.");
    } catch (error) {
      console.error("QR download failed:", error);
      notify("Unable to download the QR image.");
    }
  }

  async function clearUsedTickets() {
    if (loading) return;

    if (!getFirebaseAuth()?.currentUser) {
      notify("Please sign in to manage your tickets.");
      return;
    }

    const used = tickets.filter(ticket => ticketStatus(ticket) === "USED");

    if (!used.length) {
      notify("There are no used tickets to archive.");
      return;
    }

    loading = true;

    try {
      const data = await apiRequest("/used/archive", {
        method: "POST",
        body: JSON.stringify({})
      });

      tickets = tickets.filter(ticket => ticketStatus(ticket) !== "USED");

      if (!tickets.some(ticket => ticket.id === activeTicketId)) {
        activeTicketId = tickets[0]?.id || null;
      }

      updateWalletUI();
      await renderActiveTicket();

      notify(data.message || "Used tickets archived successfully.");
    } catch (error) {
      console.error("Ticket archive failed:", error);
      notify(error.message);
    } finally {
      loading = false;
    }
  }

  function prefillTicket(fromId, toId, tier) {
    if ($("ticket-from")) $("ticket-from").value = fromId;
    if ($("ticket-to")) $("ticket-to").value = toId;
    if ($("ticket-tier") && tier) $("ticket-tier").value = tier;

    updatePricePreview();
  }

  function attachEvents() {
    $("ticket-product")?.addEventListener("change", updatePricePreview);
    $("ticket-tier")?.addEventListener("change", updatePricePreview);
    $("ticket-from")?.addEventListener("change", updatePricePreview);
    $("ticket-to")?.addEventListener("change", updatePricePreview);

    $("ticket-form")?.addEventListener("submit", purchaseTicket);
    $("topup-btn")?.addEventListener("click", topUpWallet);
    $("validate-gate-btn")?.addEventListener("click", validateActiveTicket);
    $("download-qr-btn")?.addEventListener("click", downloadQR);
    $("clear-used-btn")?.addEventListener("click", clearUsedTickets);

    $("ticket-list")?.addEventListener("click", event => {
      const button = event.target.closest("[data-view-ticket]");
      if (!button) return;

      const ticketId = button.dataset.viewTicket;

      if (!tickets.some(ticket => ticket.id === ticketId)) return;

      activeTicketId = ticketId;
      renderActiveTicket();
    });
  }

  function init() {
    if (initialized) return;

    initialized = true;

    populateStations($("ticket-from"));
    populateStations($("ticket-to"));
    attachEvents();
    updatePricePreview();
    updateWalletUI();
    clearQR();

    const auth = getFirebaseAuth();

    if (auth) {
      authListener = auth.onAuthStateChanged(user => {
        if (user) {
          if (currentUid !== user.uid) {
            clearAccountData();
          }

          currentUid = user.uid;
          loadAccountData();
        } else {
          clearAccountData();
        }
      });
    } else {
      notify("Firebase authentication is unavailable.");
    }

    console.log("MetroPulse account-based ticketing initialized.");
  }

  return {
    init,
    prefillTicket,
    validateTicket: ticketId => {
      activeTicketId = ticketId;
      validateActiveTicket();
    },
    updateWalletUI,
    getWalletBalance: () => walletBalance,
    getTickets: () => tickets.slice(),
    getEcoPoints: () => ecoPoints,
    refresh: loadAccountData
  };
})();

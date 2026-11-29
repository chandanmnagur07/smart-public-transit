
const express = require("express");
const adminAuth = require("../firebaseAdmin");

const router = express.Router();
const db = adminAuth.db;

const INITIAL_WALLET_BALANCE = 25;
const INITIAL_ECO_POINTS = 120;
const DEMO_TOPUP_AMOUNT = 100;

const PRODUCTS = {
  single: { label: "Single Journey Ticket", basePrice: 15, validityHours: 2 },
  day_pass: { label: "24-Hour Unlimited Day Pass", basePrice: 60, validityHours: 24 },
  week_pass: { label: "7-Day Commuter Pass", basePrice: 250, validityHours: 168 },
  student_month: { label: "Student Monthly Smart Pass", basePrice: 900, validityHours: 720 }
};

const TIERS = {
  regular: { label: "Regular Adult", multiplier: 1 },
  student: { label: "Student", multiplier: 0.6 },
  senior: { label: "Senior / Access", multiplier: 0.5 }
};

const STATION_IDS = new Set([
  "STN-AP", "STN-WP", "STN-NG", "STN-TH",
  "STN-UC", "STN-OT", "STN-CS", "STN-CH",
  "STN-HC", "STN-EB", "STN-SC", "STN-SL",
  "STN-MS", "STN-IV"
]);

function userCollection(uid, collection) {
  return db.collection("users").doc(uid).collection(collection);
}

function validName(value) {
  return typeof value === "string" &&
    value.trim().length >= 2 &&
    value.trim().length <= 60;
}

function money(value) {
  return Number(Number(value).toFixed(2));
}

function calculatePrice(productId, tier) {
  return money(PRODUCTS[productId].basePrice * TIERS[tier].multiplier);
}

function sendError(res, status, message) {
  return res.status(status).json({
    success: false,
    message
  });
}

async function ensureWallet(uid) {
  const walletRef = userCollection(uid, "wallet").doc("main");

  await db.runTransaction(async transaction => {
    const snapshot = await transaction.get(walletRef);

    if (!snapshot.exists) {
      const now = Date.now();

      transaction.set(walletRef, {
        balance: INITIAL_WALLET_BALANCE,
        ecoPoints: INITIAL_ECO_POINTS,
        currency: "INR",
        createdAt: now,
        updatedAt: now
      });
    }
  });

  return walletRef;
}

// GET /api/tickets
router.get("/", async (req, res) => {
  try {
    const uid = req.userId;
    const walletRef = await ensureWallet(uid);

    const [walletSnapshot, ticketSnapshot] = await Promise.all([
      walletRef.get(),
      userCollection(uid, "tickets")
        .orderBy("createdAt", "desc")
        .limit(100)
        .get()
    ]);

    const wallet = walletSnapshot.data() || {};

    const tickets = ticketSnapshot.docs
      .map(doc => ({
        id: doc.id,
        ...doc.data()
      }))
      .filter(ticket => !ticket.archivedAt);

    return res.json({
      success: true,
      wallet: {
        balance: money(wallet.balance || 0),
        ecoPoints: Number(wallet.ecoPoints || 0),
        currency: "INR"
      },
      tickets
    });
  } catch (error) {
    console.error("Ticket retrieval failed:", error.message);
    return sendError(res, 500, "Unable to load your tickets.");
  }
});

// GET /api/tickets/wallet/transactions
router.get("/wallet/transactions", async (req, res) => {
  try {
    const snapshot = await userCollection(req.userId, "walletTransactions")
      .orderBy("createdAt", "desc")
      .limit(100)
      .get();

    const transactions = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    return res.json({
      success: true,
      transactions
    });
  } catch (error) {
    console.error("Wallet history retrieval failed:", error.message);
    return sendError(res, 500, "Unable to load wallet transactions.");
  }
});

// GET /api/tickets/rewards
router.get("/rewards", async (req, res) => {
  try {
    const [walletRef, rewardsSnapshot] = await Promise.all([
      ensureWallet(req.userId),
      userCollection(req.userId, "rewards")
        .orderBy("createdAt", "desc")
        .limit(100)
        .get()
    ]);

    const walletSnapshot = await walletRef.get();
    const wallet = walletSnapshot.data() || {};

    const rewards = rewardsSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    return res.json({
      success: true,
      ecoPoints: Number(wallet.ecoPoints || 0),
      rewards
    });
  } catch (error) {
    console.error("Rewards retrieval failed:", error.message);
    return sendError(res, 500, "Unable to load eco rewards.");
  }
});

// POST /api/tickets
router.post("/", async (req, res) => {
  try {
    const uid = req.userId;
    const {
      productId,
      tier = "regular",
      passengerName,
      fromId = "",
      toId = ""
    } = req.body || {};

    if (!PRODUCTS[productId]) {
      return sendError(res, 400, "Select a valid ticket or pass.");
    }

    if (!TIERS[tier]) {
      return sendError(res, 400, "Select a valid passenger category.");
    }

    if (!validName(passengerName)) {
      return sendError(res, 400, "Passenger name must contain 2 to 60 characters.");
    }

    if (productId === "single") {
      if (
        typeof fromId !== "string" ||
        typeof toId !== "string" ||
        !STATION_IDS.has(fromId) ||
        !STATION_IDS.has(toId) ||
        fromId === toId
      ) {
        return sendError(res, 400, "Select two different valid stations.");
      }
    }

    const product = PRODUCTS[productId];
    const price = calculatePrice(productId, tier);
    const now = Date.now();
    const expiresAt = now + product.validityHours * 60 * 60 * 1000;

    const walletRef = await ensureWallet(uid);
    const ticketRef = userCollection(uid, "tickets").doc();
    const transactionRef = userCollection(uid, "walletTransactions").doc();
    const rewardRef = userCollection(uid, "rewards").doc();

    let result;

    await db.runTransaction(async transaction => {
      const walletSnapshot = await transaction.get(walletRef);

      if (!walletSnapshot.exists) {
        throw new Error("WALLET_NOT_FOUND");
      }

      const wallet = walletSnapshot.data();
      const balance = money(wallet.balance || 0);

      if (balance < price) {
        throw new Error("INSUFFICIENT_BALANCE");
      }

      const newBalance = money(balance - price);
      const newEcoPoints = Number(wallet.ecoPoints || 0) + 10;

      const ticket = {
        productId,
        productName: product.label,
        tier,
        tierLabel: TIERS[tier].label,
        passengerName: passengerName.trim(),
        fromId: productId === "single" ? fromId : "",
        toId: productId === "single" ? toId : "",
        price,
        currency: "INR",
        createdAt: now,
        expiresAt,
        status: "VALID",
        archivedAt: null
      };

      transaction.update(walletRef, {
        balance: newBalance,
        ecoPoints: newEcoPoints,
        updatedAt: now
      });

      transaction.set(ticketRef, ticket);

      transaction.set(transactionRef, {
        type: "ticket_purchase",
        amount: -price,
        currency: "INR",
        ticketId: ticketRef.id,
        description: `Purchase: ${product.label}`,
        createdAt: now
      });

      transaction.set(rewardRef, {
        type: "ticket_purchase",
        points: 10,
        ticketId: ticketRef.id,
        description: "MetroPulse travel reward",
        createdAt: now
      });

      result = {
        id: ticketRef.id,
        ...ticket
      };
    });

    return res.status(201).json({
      success: true,
      message: "Ticket created successfully.",
      ticket: result
    });
  } catch (error) {
    if (error.message === "INSUFFICIENT_BALANCE") {
      return sendError(res, 400, "Insufficient wallet balance. Please add funds.");
    }

    console.error("Ticket purchase failed:", error.message);
    return sendError(res, 500, "Unable to create your ticket.");
  }
});

// POST /api/tickets/topup
// Demo credit only. No real payment is processed.
router.post("/topup", async (req, res) => {
  try {
    const uid = req.userId;
    const walletRef = await ensureWallet(uid);
    const transactionRef = userCollection(uid, "walletTransactions").doc();
    const now = Date.now();

    let newBalance;

    await db.runTransaction(async transaction => {
      const snapshot = await transaction.get(walletRef);

      if (!snapshot.exists) {
        throw new Error("WALLET_NOT_FOUND");
      }

      const wallet = snapshot.data();
      newBalance = money((wallet.balance || 0) + DEMO_TOPUP_AMOUNT);

      transaction.update(walletRef, {
        balance: newBalance,
        updatedAt: now
      });

      transaction.set(transactionRef, {
        type: "demo_topup",
        amount: DEMO_TOPUP_AMOUNT,
        currency: "INR",
        description: "Demonstration wallet credit - not a real payment",
        createdAt: now
      });
    });

    return res.json({
      success: true,
      message: "Demonstration wallet credit added. No real payment was processed.",
      wallet: {
        balance: newBalance,
        currency: "INR"
      }
    });
  } catch (error) {
    console.error("Wallet top-up failed:", error.message);
    return sendError(res, 500, "Unable to update your wallet.");
  }
});

// POST /api/tickets/:ticketId/validate
router.post("/:ticketId/validate", async (req, res) => {
  try {
    const uid = req.userId;
    const ticketId = req.params.ticketId;

    if (!/^[A-Za-z0-9_-]{10,100}$/.test(ticketId)) {
      return sendError(res, 400, "Invalid ticket ID.");
    }

    const ticketRef = userCollection(uid, "tickets").doc(ticketId);
    const now = Date.now();

    let updatedTicket;
    let validationError = null;

    await db.runTransaction(async transaction => {
      const snapshot = await transaction.get(ticketRef);

      if (!snapshot.exists) {
        validationError = "TICKET_NOT_FOUND";
        return;
      }

      const ticket = snapshot.data();

      if (ticket.status === "USED") {
        validationError = "TICKET_ALREADY_USED";
        return;
      }

      if (
        ticket.status !== "VALID" ||
        !Number.isFinite(Number(ticket.expiresAt)) ||
        now >= Number(ticket.expiresAt)
      ) {
        if (ticket.status !== "EXPIRED") {
          transaction.update(ticketRef, {
            status: "EXPIRED",
            updatedAt: now
          });
        }

        validationError = "TICKET_EXPIRED";
        return;
      }

      updatedTicket = {
        id: snapshot.id,
        ...ticket,
        status: "USED",
        usedAt: now,
        updatedAt: now
      };

      transaction.update(ticketRef, {
        status: "USED",
        usedAt: now,
        updatedAt: now
      });
    });

    if (validationError === "TICKET_NOT_FOUND") {
      return sendError(res, 404, "Ticket not found in your account.");
    }

    if (validationError === "TICKET_ALREADY_USED") {
      return sendError(res, 400, "This ticket has already been used.");
    }

    if (validationError === "TICKET_EXPIRED") {
      return sendError(res, 400, "This ticket has expired.");
    }

    return res.json({
      success: true,
      message: "Ticket validation completed in MetroPulse.",
      ticket: updatedTicket
    });
  } catch (error) {
    console.error("Ticket validation failed:", error.message);
    return sendError(res, 500, "Unable to validate this ticket.");
  }
});

// POST /api/tickets/used/archive
router.post("/used/archive", async (req, res) => {
  try {
    const uid = req.userId;
    const ticketsRef = userCollection(uid, "tickets");

    const snapshot = await ticketsRef
      .where("status", "==", "USED")
      .limit(100)
      .get();

    const usedTickets = snapshot.docs.filter(
      doc => !doc.data().archivedAt
    );

    if (!usedTickets.length) {
      return res.json({
        success: true,
        message: "There are no used tickets to archive.",
        archived: 0
      });
    }

    const batch = db.batch();
    const now = Date.now();

    usedTickets.forEach(doc => {
      batch.update(doc.ref, {
        archivedAt: now,
        updatedAt: now
      });
    });

    await batch.commit();

    return res.json({
      success: true,
      message: "Used tickets archived successfully.",
      archived: usedTickets.length
    });
  } catch (error) {
    console.error("Ticket archive failed:", error.message);
    return sendError(res, 500, "Unable to archive used tickets.");
  }
});

module.exports = router;

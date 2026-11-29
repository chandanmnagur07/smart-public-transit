
const express = require("express");
const { db } = require("../firebaseAdmin");

const router = express.Router();

const VALID_TYPES = [
  "general",
  "accessibility",
  "medical",
  "security"
];

const MAX_NOTE_LENGTH = 500;

function sendError(res, status, message) {
  return res.status(status).json({
    success: false,
    message
  });
}

// POST /api/safety
router.post("/", async (req, res) => {
  try {
    const uid = req.userId;
    const { station, type, note = "" } = req.body || {};

    if (!uid) {
      return sendError(res, 401, "Please sign in to continue.");
    }

    if (
      typeof station !== "string" ||
      !station.trim() ||
      station.trim().length > 120
    ) {
      return sendError(res, 400, "Please provide a valid station.");
    }

    if (
      typeof type !== "string" ||
      !VALID_TYPES.includes(type)
    ) {
      return sendError(res, 400, "Please select a valid assistance type.");
    }

    if (
      typeof note !== "string" ||
      note.trim().length > MAX_NOTE_LENGTH
    ) {
      return sendError(
        res,
        400,
        "Report details must be within 500 characters."
      );
    }

    const now = Date.now();

    const report = {
      station: station.trim(),
      type,
      note: note.trim(),
      status: "Received",
      createdAt: now,
      updatedAt: now
    };

    const document = await db
      .collection("users")
      .doc(uid)
      .collection("safetyReports")
      .add(report);

    return res.status(201).json({
      success: true,
      message: "Safety report saved successfully. This does not contact emergency services.",
      report: {
        id: document.id,
        ...report
      }
    });
  } catch (error) {
    console.error("Safety report save error:", error.message);
    return sendError(res, 500, "Unable to save your safety report.");
  }
});

// GET /api/safety
router.get("/", async (req, res) => {
  try {
    const uid = req.userId;

    if (!uid) {
      return sendError(res, 401, "Please sign in to continue.");
    }

    const snapshot = await db
      .collection("users")
      .doc(uid)
      .collection("safetyReports")
      .orderBy("createdAt", "desc")
      .limit(50)
      .get();

    const reports = snapshot.docs.map(document => ({
      id: document.id,
      ...document.data()
    }));

    return res.json({
      success: true,
      reports
    });
  } catch (error) {
    console.error("Safety report retrieval error:", error.message);
    return sendError(res, 500, "Unable to retrieve safety reports.");
  }
});

module.exports = router;

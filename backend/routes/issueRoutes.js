
const express = require("express");
const adminAuth = require("../firebaseAdmin");

const router = express.Router();
const db = adminAuth.db;

const VALID_CATEGORIES = {
  delay: "Transit Delay",
  crowding: "Crowding",
  cleanliness: "Cleanliness",
  accessibility: "Accessibility",
  other: "Other"
};

function sendError(res, status, message) {
  return res.status(status).json({
    success: false,
    message
  });
}

// POST /api/issues
router.post("/", async (req, res) => {
  try {
    const uid = req.userId;
    const { category, description, station = "" } = req.body || {};

    if (!uid) {
      return sendError(res, 401, "Please sign in to submit an issue.");
    }

    if (
      typeof category !== "string" ||
      !VALID_CATEGORIES[category]
    ) {
      return sendError(res, 400, "Select a valid issue category.");
    }

    if (
      typeof description !== "string" ||
      description.trim().length < 5 ||
      description.trim().length > 1000
    ) {
      return sendError(
        res,
        400,
        "Description must contain 5 to 1000 characters."
      );
    }

    if (
      typeof station !== "string" ||
      station.trim().length > 120
    ) {
      return sendError(res, 400, "Invalid station information.");
    }

    const now = Date.now();

    const report = {
      category: VALID_CATEGORIES[category],
      categoryId: category,
      description: description.trim(),
      station: station.trim(),
      status: "Received",
      createdAt: now,
      updatedAt: now
    };

    const document = await db
      .collection("users")
      .doc(uid)
      .collection("issueReports")
      .add(report);

    return res.status(201).json({
      success: true,
      message: "Issue report saved to your account successfully.",
      issue: {
        id: document.id,
        ...report
      }
    });
  } catch (error) {
    console.error("Issue report submission failed:", error.message);
    return sendError(res, 500, "Unable to save your issue report.");
  }
});

// GET /api/issues
router.get("/", async (req, res) => {
  try {
    const uid = req.userId;

    if (!uid) {
      return sendError(res, 401, "Please sign in to view your reports.");
    }

    const snapshot = await db
      .collection("users")
      .doc(uid)
      .collection("issueReports")
      .orderBy("createdAt", "desc")
      .limit(50)
      .get();

    const issues = snapshot.docs.map(document => ({
      id: document.id,
      ...document.data()
    }));

    return res.json({
      success: true,
      issues
    });
  } catch (error) {
    console.error("Issue report retrieval failed:", error.message);
    return sendError(res, 500, "Unable to load your issue reports.");
  }
});

module.exports = router;

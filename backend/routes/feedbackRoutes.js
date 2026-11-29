
const express = require("express");
const { db } = require("../firebaseAdmin");

const router = express.Router();

const MAX_COMMENT_LENGTH = 1000;

function sendError(res, status, message) {
  return res.status(status).json({
    success: false,
    message
  });
}

// POST /api/feedback
router.post("/", async (req, res) => {
  try {
    const uid = req.userId;
    const { line, rating, comment } = req.body || {};
    const numericRating = Number(rating);

    if (!uid) {
      return sendError(res, 401, "Please sign in to submit feedback.");
    }

    if (
      typeof line !== "string" ||
      !line.trim() ||
      line.trim().length > 100
    ) {
      return sendError(res, 400, "Please select a valid transit line.");
    }

    if (
      !Number.isInteger(numericRating) ||
      numericRating < 1 ||
      numericRating > 5
    ) {
      return sendError(res, 400, "Rating must be between 1 and 5.");
    }

    if (
      typeof comment !== "string" ||
      !comment.trim() ||
      comment.trim().length > MAX_COMMENT_LENGTH
    ) {
      return sendError(
        res,
        400,
        "Please enter feedback within 1000 characters."
      );
    }

    const now = Date.now();

    const feedback = {
      line: line.trim(),
      rating: numericRating,
      comment: comment.trim(),
      createdAt: now,
      updatedAt: now
    };

    const document = await db
      .collection("users")
      .doc(uid)
      .collection("passengerFeedback")
      .add(feedback);

    return res.status(201).json({
      success: true,
      message: "Passenger feedback saved successfully.",
      feedback: {
        id: document.id,
        ...feedback
      }
    });
  } catch (error) {
    console.error("Passenger feedback save error:", error.message);
    return sendError(res, 500, "Unable to save passenger feedback.");
  }
});

// GET /api/feedback
router.get("/", async (req, res) => {
  try {
    const uid = req.userId;

    if (!uid) {
      return sendError(res, 401, "Please sign in to view feedback.");
    }

    const snapshot = await db
      .collection("users")
      .doc(uid)
      .collection("passengerFeedback")
      .orderBy("createdAt", "desc")
      .limit(50)
      .get();

    const feedbackItems = snapshot.docs.map(document => ({
      id: document.id,
      ...document.data()
    }));

    return res.json({
      success: true,
      feedback: feedbackItems
    });
  } catch (error) {
    console.error("Feedback retrieval error:", error.message);
    return sendError(res, 500, "Unable to retrieve passenger feedback.");
  }
});

module.exports = router;
    
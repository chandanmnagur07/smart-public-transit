
const express = require("express");
const cors = require("cors");
require("dotenv").config();

const auth = require("./middleware/auth");

const busRoutes = require("./routes/busroutes");
const metroRoutes = require("./routes/metroroutes");
const authRoutes = require("./routes/authRoutes");
const safetyRoutes = require("./routes/safetyRoutes");
const feedbackRoutes = require("./routes/feedbackRoutes");
const ticketRoutes = require("./routes/ticketRoutes");
const issueRoutes = require("./routes/issueRoutes");

const app = express();

app.disable("x-powered-by");

const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map(origin => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (
      !origin ||
      allowedOrigins.length === 0 ||
      allowedOrigins.includes(origin)
    ) {
      return callback(null, true);
    }

    return callback(new Error("Origin not allowed by CORS."));
  }
}));

app.use(express.json({ limit: "10kb" }));

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Smart Public Transit System API",
    services: [
      "City Bus",
      "Metro",
      "Firebase Authentication",
      "Cloud Firestore User Profiles",
      "Cloud Firestore Safety Reports",
      "Cloud Firestore Passenger Feedback",
      "Cloud Firestore Issue Reports",
      "Cloud Firestore Tickets and Wallet"
    ]
  });
});

app.get("/api/status", (req, res) => {
  res.json({
    success: true,
    message: "Backend connected successfully"
  });
});

app.use("/api/auth", authRoutes);

app.use("/api/buses", auth, busRoutes);
app.use("/api/metros", auth, metroRoutes);
app.use("/api/safety", auth, safetyRoutes);
app.use("/api/feedback", auth, feedbackRoutes);
app.use("/api/issues", auth, issueRoutes);
app.use("/api/tickets", auth, ticketRoutes);

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "API endpoint not found."
  });
});

app.use((err, req, res, next) => {
  console.error("Server error:", err.message);

  if (res.headersSent) {
    return next(err);
  }

  const status = err.status || err.statusCode || 500;

  res.status(status).json({
    success: false,
    message: status === 413
      ? "Request is too large."
      : status === 400
        ? "Invalid request data."
        : status === 500
          ? "Something went wrong on the server."
          : "Request could not be processed."
  });
});

if (require.main === module) {
  const PORT = process.env.PORT || 5000;

  app.listen(PORT, () => {
    console.log(`Smart Public Transit Server running on port ${PORT}`);
  });
}

module.exports = app;


const express = require("express");
const cors = require("cors");
require("dotenv").config();

const busRoutes = require("./routes/busroutes");
const metroRoutes = require("./routes/metroroutes");
const authRoutes = require("./routes/authRoutes");

const app = express();

app.use(cors());
app.use(express.json({ limit: "10kb" }));

app.get("/", (req, res) => {
    res.json({
        success: true,
        message: "Smart Public Transit System API",
        services: ["City Bus", "Metro", "User Authentication"]
    });
});

app.get("/api/status", (req, res) => {
    res.json({
        success: true,
        message: "Backend connected successfully"
    });
});

app.use("/api/auth", authRoutes);
app.use("/api/buses", busRoutes);
app.use("/api/metros", metroRoutes);

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "API endpoint not found."
    });
});

app.use((err, req, res, next) => {
    console.error("Server error:", err.message);
    res.status(err.status || 500).json({
        success: false,
        message: err.status === 413
            ? "Request is too large."
            : err.status === 400
                ? "Invalid request data."
                : "Something went wrong on the server."
    });
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log(`Smart Public Transit Server running at http://localhost:${PORT}`);
});

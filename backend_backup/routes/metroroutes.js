
const express = require("express");
const router = express.Router();

// Demonstration metro data 
const metros = [
    {
        id: "METRO101",
        line: "Purple Line",
        from: "Whitefield",
        to: "Challaghatta",
        stations: [
            "Whitefield",
            "ITPL",
            "KR Puram",
            "Indiranagar",
            "MG Road",
            "Majestic",
            "Vijayanagar",
            "Challaghatta"
        ],
        departure: "08:00 AM",
        frequency: "5 minutes",
        fare: 45,
        status: "Running"
    },
    {
        id: "METRO102",
        line: "Green Line",
        from: "Madavara",
        to: "Silk Institute",
        stations: [
            "Madavara",
            "Nagasandra",
            "Yeshwanthpur",
            "Mantri Square",
            "Majestic",
            "National College",
            "Silk Institute"
        ],
        departure: "08:15 AM",
        frequency: "6 minutes",
        fare: 40,
        status: "Running"
    }
];

// Get all metro routes
router.get("/", (req, res) => {
    res.json({
        success: true,
        count: metros.length,
        metros
    });
});

// Search metro routes
router.get("/search", (req, res) => {
    const { from, to } = req.query;

    if (!from || !to) {
        return res.status(400).json({
            success: false,
            message: "Please provide both from and to stations"
        });
    }

    const results = metros.filter(metro =>
        metro.stations.some(
            station => station.toLowerCase() === from.toLowerCase()
        ) &&
        metro.stations.some(
            station => station.toLowerCase() === to.toLowerCase()
        )
    );

    res.json({
        success: true,
        count: results.length,
        metros: results
    });
});

// Get metro by ID
router.get("/:id", (req, res) => {
    const metro = metros.find(
        item => item.id === req.params.id
    );

    if (!metro) {
        return res.status(404).json({
            success: false,
            message: "Metro route not found"
        });
    }

    res.json({
        success: true,
        metro
    });
});

module.exports = router;

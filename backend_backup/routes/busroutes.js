
const express = require("express");
const router = express.Router();

// Demonstration city bus data
const buses = [
    {
        id: "BUS101",
        number: "500D",
        name: "City Express",
        from: "Majestic",
        to: "Electronic City",
        stops: ["Majestic", "Lalbagh", "BTM Layout", "Silk Board", "Electronic City"],
        departure: "08:00 AM",
        arrival: "09:15 AM",
        fare: 35,
        status: "On Time"
    },
    {
        id: "BUS102",
        number: "335E",
        name: "Airport Connection",
        from: "Majestic",
        to: "Hebbal",
        stops: ["Majestic", "Mekhri Circle", "Hebbal"],
        departure: "08:30 AM",
        arrival: "09:10 AM",
        fare: 25,
        status: "On Time"
    },
    {
        id: "BUS103",
        number: "201R",
        name: "City Connector",
        from: "Indiranagar",
        to: "Majestic",
        stops: ["Indiranagar", "Ulsoor", "MG Road", "Majestic"],
        departure: "09:00 AM",
        arrival: "09:40 AM",
        fare: 20,
        status: "Delayed"
    }
];

// Get all buses
router.get("/", (req, res) => {
    res.json({
        success: true,
        count: buses.length,
        buses
    });
});

// Search buses
router.get("/search", (req, res) => {
    const { from, to } = req.query;

    if (!from || !to) {
        return res.status(400).json({
            success: false,
            message: "Please provide both from and to locations"
        });
    }

    const results = buses.filter(bus =>
        bus.from.toLowerCase() === from.toLowerCase() &&
        bus.to.toLowerCase() === to.toLowerCase()
    );

    res.json({
        success: true,
        count: results.length,
        buses: results
    });
});

// Get bus by ID
router.get("/:id", (req, res) => {
    const bus = buses.find(
        item => item.id === req.params.id
    );

    if (!bus) {
        return res.status(404).json({
            success: false,
            message: "Bus not found"
        });
    }

    res.json({
        success: true,
        bus
    });
});

module.exports = router;

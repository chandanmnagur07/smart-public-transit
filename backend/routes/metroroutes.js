const express = require("express");
const router = express.Router();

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

const normalize = value => String(value || "").trim().toLowerCase();

router.get("/", (req, res) => {
  res.json({
    success: true,
    count: metros.length,
    metros
  });
});

router.get("/search", (req, res) => {
  const from = normalize(req.query.from);
  const to = normalize(req.query.to);

  if (!from || !to) {
    return res.status(400).json({
      success: false,
      message: "Please provide both starting and destination stations."
    });
  }

  if (from === to) {
    return res.status(400).json({
      success: false,
      message: "Starting station and destination must be different."
    });
  }

  const results = metros.filter(metro => {
    const stations = metro.stations.map(normalize);
    const fromIndex = stations.indexOf(from);
    const toIndex = stations.indexOf(to);

    return fromIndex !== -1 && toIndex > fromIndex;
  });

  res.json({
    success: true,
    count: results.length,
    metros: results
  });
});

router.get("/:id", (req, res) => {
  const metro = metros.find(item => item.id === req.params.id);

  if (!metro) {
    return res.status(404).json({
      success: false,
      message: "Metro route not found."
    });
  }

  res.json({
    success: true,
    metro
  });
});

module.exports = router;
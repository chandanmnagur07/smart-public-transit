# MetroPulse — Smart Public Transit System (SDF Project)

A complete, zero-dependency web application built with **HTML5, CSS3, and Vanilla JavaScript** simulating an intelligent urban public transit platform across Metro, E-Bus, and Tram networks.

## Project Structure

```text
smart-public-transit/
├── index.html          # Main multi-view semantic HTML5 layout
├── css/
│   └── styles.css      # Responsive CSS Grid/Flexbox + Light/Dark themes
├── js/
│   ├── data.js         # Transit stations, amenities, lines, fleet & analytics data
│   ├── tracker.js      # Interactive SVG map, live vehicle animation & arrival board
│   ├── planner.js      # State-space Dijkstra route planner, 3-way compare & E-Scooter
│   ├── ticketing.js    # Transit wallet, Eco-Rewards, fare engine & Canvas QR generator
│   ├── analytics.js    # KPI cards, Canvas bar & mode-share donut charts, CSV export
│   ├── services.js     # Station directory, EV bike docks, SOS dispatch & feedback
│   └── app.js          # Tab navigation, live clock, theme toggle & toast alerts
└── README.md           # Project overview & running instructions
```

## Key Features

1. **Live Transit Network & Vehicle Tracker**: Interactive SVG map with 14 stations, 5 lines (`M1 Blue`, `M2 Emerald`, `B1 Express`, `B2 Campus`, `T1 Tram`), 10 animated vehicles, mode filters, simulation speed controls (`1x / 2x / 4x`), delay injection, and live station arrival boards.
2. **Multimodal Route Planner**: Shortest-path Dijkstra routing optimizing for **Fastest Arrival**, **Fewest Transfers**, or **Lowest Fare**, with Regular/Student/Senior discounts and CO₂ emissions savings.
3. **Digital Smart Pass & QR Ticketing**: Persistent `localStorage` transit wallet, single/day/week/monthly passes, deterministic Canvas QR pass rendering, simulated gate scan validation, and PNG export.
4. **Crowd & Analytics Dashboard**: Live KPI summary, interactive Canvas hourly ridership chart with hover tooltips, active service alerts feed, and per-line occupancy/schedule adherence table.

## How to Run Locally

Open a terminal inside `smart-public-transit/` and start a local HTTP server:

```bash
# Option 1: Using Python
python -m http.server 8080

# Option 2: Using Node.js
npx --yes serve -l 8080
```

Then open `http://localhost:8080` in your browser (or open `index.html` directly).

## Deploy frontend and backend to Netlify

The root `netlify.toml` publishes `frontend/`, deploys the Express API as a
Netlify Function, and routes `/api/*` to that function.

1. Import this repository into Netlify from GitHub, using the repository root
   as the base directory. Netlify reads the build, publish, and function paths
   from `netlify.toml`.
2. In the Netlify site's environment variables, set
   `FIREBASE_SERVICE_ACCOUNT` to the complete Firebase Admin service-account
   JSON. Enter it directly in Netlify; never commit or share the credential.
3. Add the Netlify site domain to Firebase Authentication's authorized domains.
4. Deploy the site. The frontend and API are served from the same origin, and
   protected API requests include Firebase ID tokens.

The profile API uses Firebase Authentication as its persistent store, so it
does not depend on writable local files in the hosted runtime.

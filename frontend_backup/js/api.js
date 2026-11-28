
const API_BASE_URL = "http://localhost:5000/api";

// Fetch all city buses
async function getBuses() {
    try {
        const response = await fetch(`${API_BASE_URL}/buses`);

        if (!response.ok) {
            throw new Error("Bus API request failed");
        }

        const data = await response.json();
        return data.buses || [];

    } catch (error) {
        console.error("Bus API Error:", error);
        return [];
    }
}

// Fetch all metro routes
async function getMetros() {
    try {
        const response = await fetch(`${API_BASE_URL}/metros`);

        if (!response.ok) {
            throw new Error("Metro API request failed");
        }

        const data = await response.json();
        return data.metros || [];

    } catch (error) {
        console.error("Metro API Error:", error);
        return [];
    }
}

// Search city buses
async function searchBuses(from, to) {
    try {
        const url = `${API_BASE_URL}/buses/search?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error("Bus search failed");
        }

        const data = await response.json();
        return data.buses || [];

    } catch (error) {
        console.error("Bus Search Error:", error);
        return [];
    }
}

// Search metro routes
async function searchMetros(from, to) {
    try {
        const url = `${API_BASE_URL}/metros/search?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error("Metro search failed");
        }

        const data = await response.json();
        return data.metros || [];

    } catch (error) {
        console.error("Metro Search Error:", error);
        return [];
    }
}

// Check backend connection
async function checkBackendConnection() {
    try {
        const response = await fetch(`${API_BASE_URL}/status`);

        if (!response.ok) {
            throw new Error("Backend connection failed");
        }

        return await response.json();

    } catch (error) {
        console.error("Backend Connection Error:", error);
        return {
            success: false,
            message: "Backend is not connected"
        };
    }
}

// Make functions available to other frontend files
window.MetroPulseAPI = {
    getBuses,
    getMetros,
    searchBuses,
    searchMetros,
    checkBackendConnection
};

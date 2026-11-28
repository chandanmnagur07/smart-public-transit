const path = require("path");
const fs = require("fs");

const {
    initializeApp,
    cert,
    getApps
} = require("firebase-admin/app");

const {
    getAuth
} = require("firebase-admin/auth");

const serviceAccountPath = path.join(__dirname, "firebase-service-account.json");

const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT
    ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
    : fs.existsSync(serviceAccountPath)
        ? require(serviceAccountPath)
        : null;

if (!serviceAccount) {
    throw new Error(
        "Set FIREBASE_SERVICE_ACCOUNT or provide backend/firebase-service-account.json."
    );
}

const app = getApps().length
    ? getApps()[0]
    : initializeApp({
        credential: cert(serviceAccount)
    });

const adminAuth = getAuth(app);

module.exports = adminAuth;
const path = require("path");

const {
    initializeApp,
    cert,
    getApps
} = require("firebase-admin/app");

const {
    getAuth
} = require("firebase-admin/auth");

const serviceAccountPath = path.join(
    __dirname,
    "firebase-service-account.json"
);

const serviceAccount = require(serviceAccountPath);

const app = getApps().length
    ? getApps()[0]
    : initializeApp({
        credential: cert(serviceAccount)
    });

const adminAuth = getAuth(app);

module.exports = adminAuth;
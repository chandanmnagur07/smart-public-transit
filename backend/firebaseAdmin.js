const path = require("path");
const fs = require("fs");

const { initializeApp, cert, getApps } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");

const serviceAccountPath = path.join(
  __dirname,
  "firebase-service-account.json"
);

let serviceAccount;

try {
  serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT
    ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
    : fs.existsSync(serviceAccountPath)
      ? require(serviceAccountPath)
      : null;
} catch (error) {
  throw new Error("Firebase service account configuration is invalid.");
}

if (
  !serviceAccount ||
  !serviceAccount.project_id ||
  !serviceAccount.client_email ||
  !serviceAccount.private_key
) {
  throw new Error(
    "Configure FIREBASE_SERVICE_ACCOUNT or provide backend/firebase-service-account.json."
  );
}

const app = getApps().length
  ? getApps()[0]
  : initializeApp({
      credential: cert(serviceAccount)
    });

const adminAuth = getAuth(app);
const db = getFirestore(app);

module.exports = adminAuth;
module.exports.db = db;
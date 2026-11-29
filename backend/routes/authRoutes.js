
const express = require("express");
const auth = require("../middleware/auth");
const adminAuth = require("../firebaseAdmin");
const db = adminAuth.db;

const router = express.Router();

function cleanUser(user, profile = {}) {
  return {
    id: user.uid,
    uid: user.uid,
    name: user.displayName || profile.name || "",
    email: user.email || profile.email || "",
    phone: user.phoneNumber || profile.phone || "",
    createdAt: user.metadata?.creationTime || profile.createdAt || null,
    updatedAt: profile.updatedAt || null
  };
}

function profileReference(uid) {
  return db.collection("users").doc(uid);
}

async function saveProfile(user) {
  const reference = profileReference(user.uid);
  const now = new Date().toISOString();

  await reference.set({
    uid: user.uid,
    name: user.displayName || "",
    email: user.email || "",
    phone: user.phoneNumber || "",
    createdAt: user.metadata?.creationTime || now,
    updatedAt: now
  }, { merge: true });

  return reference;
}

router.get("/me", auth, async (req, res) => {
  try {
    const user = await adminAuth.getUser(req.userId);
    const reference = await saveProfile(user);
    const snapshot = await reference.get();

    return res.json({
      success: true,
      user: cleanUser(user, snapshot.data() || {})
    });
  } catch (error) {
    console.error("Profile retrieval failed:", error.code || error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to load your profile."
    });
  }
});

router.patch("/me", auth, async (req, res) => {
  try {
    const body = req.body || {};
    const updates = {};

    if (body.name !== undefined) {
      if (
        typeof body.name !== "string" ||
        body.name.trim().length < 2 ||
        body.name.trim().length > 60
      ) {
        return res.status(400).json({
          success: false,
          message: "Name must contain 2 to 60 characters."
        });
      }

      updates.displayName = body.name.trim();
    }

    if (body.phone !== undefined) {
      if (
        typeof body.phone !== "string" ||
        (body.phone.trim() && !/^\+?[0-9]{7,15}$/.test(body.phone.trim()))
      ) {
        return res.status(400).json({
          success: false,
          message: "Enter a valid phone number."
        });
      }

      updates.phoneNumber = body.phone.trim();
    }

    if (!Object.keys(updates).length) {
      return res.status(400).json({
        success: false,
        message: "No valid profile changes provided."
      });
    }

    const user = await adminAuth.updateUser(req.userId, updates);
    const reference = await saveProfile(user);
    const snapshot = await reference.get();

    return res.json({
      success: true,
      message: "Profile updated successfully.",
      user: cleanUser(user, snapshot.data() || {})
    });
  } catch (error) {
    console.error("Profile update failed:", error.code || error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to update your profile."
    });
  }
});

router.post("/logout", auth, (req, res) => {
  return res.json({
    success: true,
    message: "Sign out through Firebase to end your session."
  });
});

module.exports = router;

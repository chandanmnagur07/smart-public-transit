const express = require("express");
const auth = require("../middleware/auth");
const adminAuth = require("../firebaseAdmin");

const router = express.Router();

function cleanUser(user) {
    return {
        id: user.uid,
        name: user.displayName || "",
        email: user.email,
        phone: user.phoneNumber || "",
        createdAt: user.metadata.creationTime
    };
}

// GET USER PROFILE
router.get("/me", auth, (req, res) => {
    adminAuth.getUser(req.userId)
        .then(user => {
            res.json({
                success: true,
                user: cleanUser(user)
            });
        })
        .catch(error => {
            console.error("Profile error:", error.message);
            res.status(500).json({
                success: false,
                message: "Unable to load profile."
            });
        });
});

// UPDATE USER PROFILE
router.patch("/me", auth, (req, res) => {
    (async () => {
        const { name, phone } = req.body || {};
        const updates = {};

        if (name !== undefined) {
            if (
                typeof name !== "string" ||
                name.trim().length < 2 ||
                name.trim().length > 60
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Name must contain 2 to 60 characters."
                });
            }

            updates.displayName = name.trim();
        }

        if (phone !== undefined) {
            if (
                typeof phone !== "string" ||
                (phone.trim() !== "" &&
                 !/^\+?[0-9]{7,15}$/.test(phone.trim()))
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Enter a valid phone number."
                });
            }

            updates.phoneNumber = phone.trim() || null;
        }

        const user = await adminAuth.updateUser(req.userId, updates);

        res.json({
            success: true,
            message: "Profile updated successfully.",
            user: cleanUser(user)
        });
    })().catch(error => {
        console.error("Profile update error:", error.message);
        res.status(500).json({
            success: false,
            message: "Unable to update profile."
        });
    });
});

// LOGOUT
router.post("/logout", auth, (req, res) => {
    res.json({
        success: true,
        message: "Logout request received. Sign out through Firebase."
    });
});

module.exports = router;
const express = require("express");
const fs = require("fs");
const path = require("path");
const auth = require("../middleware/auth");

const router = express.Router();

const DATA_DIR = path.join(__dirname, "../data");
const USERS_FILE = path.join(DATA_DIR, "firebase-users.json");

if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

if (!fs.existsSync(USERS_FILE)) {
    fs.writeFileSync(USERS_FILE, "[]");
}

function readUsers() {
    const users = JSON.parse(fs.readFileSync(USERS_FILE, "utf8"));

    if (!Array.isArray(users)) {
        throw new Error("Invalid user data.");
    }

    return users;
}

function saveUsers(users) {
    const tempFile = USERS_FILE + ".tmp";

    fs.writeFileSync(tempFile, JSON.stringify(users, null, 2));
    fs.renameSync(tempFile, USERS_FILE);
}

function cleanUser(user) {
    return {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        createdAt: user.createdAt
    };
}

// GET USER PROFILE
router.get("/me", auth, (req, res) => {
    try {
        const users = readUsers();
        const firebaseUser = req.firebaseUser;

        let user = users.find(item => item.id === firebaseUser.uid);

        if (!user) {
            user = {
                id: firebaseUser.uid,
                name: firebaseUser.name || "Passenger",
                email: firebaseUser.email || "",
                phone: firebaseUser.phone_number || "",
                createdAt: new Date().toISOString()
            };

            users.push(user);
            saveUsers(users);
        }

        res.json({
            success: true,
            user: cleanUser(user)
        });
    } catch (error) {
        console.error("Profile error:", error.message);

        res.status(500).json({
            success: false,
            message: "Unable to load profile."
        });
    }
});

// UPDATE USER PROFILE
router.patch("/me", auth, (req, res) => {
    try {
        const { name, phone } = req.body || {};
        const users = readUsers();

        const index = users.findIndex(
            item => item.id === req.firebaseUser.uid
        );

        if (index === -1) {
            return res.status(404).json({
                success: false,
                message: "User profile not found."
            });
        }

        const user = users[index];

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

            user.name = name.trim();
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

            user.phone = phone.trim();
        }

        users[index] = user;
        saveUsers(users);

        res.json({
            success: true,
            message: "Profile updated successfully.",
            user: cleanUser(user)
        });
    } catch (error) {
        console.error("Profile update error:", error.message);

        res.status(500).json({
            success: false,
            message: "Unable to update profile."
        });
    }
});

// LOGOUT
router.post("/logout", auth, (req, res) => {
    res.json({
        success: true,
        message: "Logout request received. Sign out through Firebase."
    });
});

module.exports = router;

const express = require("express");
const bcrypt = require("bcryptjs");
const fs = require("fs");
const path = require("path");
const { randomBytes, randomUUID } = require("crypto");
const auth = require("../middleware/auth");
const sessions = require("../middleware/sessions");

const router = express.Router();
const DATA_DIR = path.join(__dirname, "../data");
const USERS_FILE = path.join(DATA_DIR, "users.json");

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(USERS_FILE)) fs.writeFileSync(USERS_FILE, "[]");

const readUsers = () => {
    const users = JSON.parse(fs.readFileSync(USERS_FILE, "utf8"));
    if (!Array.isArray(users)) throw new Error("Invalid user data.");
    return users;
};

const saveUsers = users => {
    const tempFile = USERS_FILE + ".tmp";
    fs.writeFileSync(tempFile, JSON.stringify(users, null, 2));
    fs.renameSync(tempFile, USERS_FILE);
};

const cleanUser = user => ({
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone || "",
    createdAt: user.createdAt
});

const validEmail = email =>
    typeof email === "string" &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const validPhone = phone =>
    phone === "" || /^\+?[0-9]{7,15}$/.test(phone);

const validName = name =>
    typeof name === "string" &&
    name.trim().length >= 2 &&
    name.trim().length <= 60;

const validPassword = password =>
    typeof password === "string" &&
    password.length >= 8 &&
    Buffer.byteLength(password, "utf8") <= 72;

// REGISTER
router.post("/register", async (req, res) => {
    try {
        const { name, email, password, phone = "" } = req.body || {};
        const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

        if (!validName(name))
            return res.status(400).json({ success: false, message: "Name must contain 2 to 60 characters." });

        if (!validEmail(normalizedEmail))
            return res.status(400).json({ success: false, message: "Enter a valid email address." });

        if (!validPassword(password))
            return res.status(400).json({ success: false, message: "Password must be at least 8 characters and no more than 72 bytes." });

        if (typeof phone !== "string" || !validPhone(phone.trim()))
            return res.status(400).json({ success: false, message: "Enter a valid phone number." });

        const users = readUsers();

        if (users.some(user => user.email === normalizedEmail))
            return res.status(409).json({ success: false, message: "An account with this email already exists." });

        const passwordHash = await bcrypt.hash(password, 12);

        const user = {
            id: randomUUID(),
            name: name.trim(),
            email: normalizedEmail,
            phone: phone.trim(),
            passwordHash,
            createdAt: new Date().toISOString()
        };

        users.push(user);
        saveUsers(users);

        res.status(201).json({
            success: true,
            message: "Registration successful. Please log in.",
            user: cleanUser(user)
        });
    } catch (error) {
        console.error("Registration error:", error.message);
        res.status(500).json({ success: false, message: "Registration failed. Please try again." });
    }
});

// LOGIN
router.post("/login", async (req, res) => {
    try {
        const { email, password } = req.body || {};
        const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

        if (!validEmail(normalizedEmail) || typeof password !== "string")
            return res.status(400).json({ success: false, message: "Enter your email and password." });

        const users = readUsers();
        const user = users.find(item => item.email === normalizedEmail);

        if (!user || !(await bcrypt.compare(password, user.passwordHash)))
            return res.status(401).json({ success: false, message: "Incorrect email or password." });

        const token = randomBytes(32).toString("hex");

        sessions.set(token, {
            userId: user.id,
            expiresAt: Date.now() + 8 * 60 * 60 * 1000
        });

        res.json({
            success: true,
            message: "Login successful.",
            token,
            user: cleanUser(user)
        });
    } catch (error) {
        console.error("Login error:", error.message);
        res.status(500).json({ success: false, message: "Login failed. Please try again." });
    }
});

// LOGOUT
router.post("/logout", auth, (req, res) => {
    sessions.delete(req.token);
    res.json({ success: true, message: "Logged out successfully." });
});

// GET PROFILE
router.get("/me", auth, (req, res) => {
    try {
        const user = readUsers().find(item => item.id === req.userId);

        if (!user)
            return res.status(404).json({ success: false, message: "User not found." });

        res.json({ success: true, user: cleanUser(user) });
    } catch (error) {
        console.error("Profile error:", error.message);
        res.status(500).json({ success: false, message: "Unable to load profile." });
    }
});

// UPDATE PROFILE
router.patch("/me", auth, (req, res) => {
    try {
        const { name, email, phone } = req.body || {};
        const users = readUsers();
        const index = users.findIndex(item => item.id === req.userId);

        if (index === -1)
            return res.status(404).json({ success: false, message: "User not found." });

        const user = users[index];

        if (name !== undefined) {
            if (!validName(name))
                return res.status(400).json({ success: false, message: "Name must contain 2 to 60 characters." });
            user.name = name.trim();
        }

        if (email !== undefined) {
            const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

            if (!validEmail(normalizedEmail))
                return res.status(400).json({ success: false, message: "Enter a valid email address." });

            if (users.some(item => item.email === normalizedEmail && item.id !== user.id))
                return res.status(409).json({ success: false, message: "This email is already in use." });

            user.email = normalizedEmail;
        }

        if (phone !== undefined) {
            if (typeof phone !== "string" || !validPhone(phone.trim()))
                return res.status(400).json({ success: false, message: "Enter a valid phone number." });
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
        res.status(500).json({ success: false, message: "Unable to update profile." });
    }
});

module.exports = router;

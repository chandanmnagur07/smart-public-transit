const sessions = require("./sessions");

module.exports = (req, res, next) => {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    const session = sessions.get(token);

    if (!session || session.expiresAt <= Date.now()) {
        if (token) sessions.delete(token);
        return res.status(401).json({
            success: false,
            message: "Please log in to continue."
        });
    }

    req.userId = session.userId;
    req.token = token;
    next();
};
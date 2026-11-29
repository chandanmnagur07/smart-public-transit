const adminAuth = require("../firebaseAdmin");

async function firebaseAuth(req, res, next) {
  const authorization = req.headers.authorization || "";

  if (!authorization.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      message: "Please sign in to continue."
    });
  }

  const token = authorization.slice(7).trim();

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Authentication token is missing."
    });
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);

    req.userId = decodedToken.uid;
    req.user = decodedToken;
    req.firebaseUser = decodedToken;

    return next();
  } catch (error) {
    console.error(
      "Firebase authentication failed:",
      error.code || error.message
    );

    return res.status(401).json({
      success: false,
      message: "Your session is invalid or expired. Please sign in again."
    });
  }
}

module.exports = firebaseAuth;
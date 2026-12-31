require("dotenv").config();
const mongoose = require("mongoose");
const app = require("./app");
const Business = require("./models/Business");
const { refreshDemo } = require("./services/demoService");
const { prepare } = require("./services/topicService");
const { addMissingMemberships } = require("./services/membershipService");

const PORT = process.env.PORT || 5000;
// On this computer, only this computer can connect. Live, the hosting company's proxy needs to reach
// the server, and it adds HTTPS.
const HOST = process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1";

// Render's free server sleeps after 15 minutes without a visitor, so the live site visits itself.
// Render sets RENDER_EXTERNAL_URL. On this computer it is empty and nothing happens.
const LIVE_URL = process.env.RENDER_EXTERNAL_URL;
const TEN_MINUTES = 10 * 60 * 1000;

function updateDemo() {
  // Only does something when DEMO_PASSWORD is set
  refreshDemo(process.env.DEMO_PASSWORD).catch((err) => console.error("The demo was not updated:", err.message));
}

async function stayAwake() {
  try {
    const response = await fetch(`${LIVE_URL}/api/health`, { signal: AbortSignal.timeout(60000) });
    if (!response.ok) console.error("The visit to stay awake got status", response.status);
  } catch (error) {
    console.error("The visit to stay awake failed:", error.message);
  }
  updateDemo(); // a server that never sleeps still needs a new demo each day
}

// Express calls this once the server has started, or with an error if it could not start.
function handleListen(error) {
  if (error) {
    if (error.code === "EADDRINUSE") {
      console.error(`Port ${PORT} is already in use. The server is probably running in another terminal.`);
    } else {
      console.error("The server could not start:", error.message);
    }
    process.exit(1);
  }

  console.log(`isAIO server running on port ${PORT}`);
  // Gets the assistant ready before the first question.
  prepare().catch((err) => console.error("AI is not ready:", err.message));
  updateDemo();
  if (LIVE_URL) setInterval(stayAwake, TEN_MINUTES);
}

// Start Server
async function startServer() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    // Removes the old rule that allowed only one business.
    await Business.syncIndexes();
    await addMissingMemberships();

    console.log("MongoDB connected successfully!");

    app.listen(PORT, HOST, handleListen);
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
    process.exit(1);
  }
}

startServer();

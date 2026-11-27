// For scripts that ask the real AI routes questions (the evaluation, the nightly prewarm): load backend/.env,
// sign every request in as a fixed script user, and serve the routes on 127.0.0.1 only, never on a public port.

const path = require("path");

function loadEnv() {
  require("dotenv").config({ path: path.resolve(__dirname, "../../.env"), override: false, quiet: true });
}

/** Replaces the login check before the AI routes load it. Call before requiring routes/ai. */
function bypassLogin(userId) {
  const authPath = require.resolve("../../routes/auth");
  require(authPath);
  require.cache[authPath].exports.requireAuth = (req, _res, next) => {
    req.user = { id: userId, email: `${userId}@localhost` };
    next();
  };
}

async function startAiServer() {
  const express = require("express");
  const aiRouter = require("../../routes/ai");
  const app = express();
  app.use(express.json());
  app.use("/api/ai", aiRouter);
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  return {
    base: `http://127.0.0.1:${server.address().port}/api/ai`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

module.exports = { bypassLogin, loadEnv, startAiServer };

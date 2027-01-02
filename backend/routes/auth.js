const crypto = require("crypto");
const express = require("express");
const { users, account } = require("../repositories");
const { getSupabaseUser, forgetToken } = require("../services/supabaseAuth");
const { success, failure } = require("../utils/response");

const router = express.Router();

function isDuplicateKeyError(error) {
  return error && typeof error === "object" && error.code === "23505";
}

function sanitizeUser(user) {
  return {
    id: String(user.id),
    name: user.name,
    email: user.email,
    emailVerified: Boolean(user.emailVerified),
    avatarUrl: user.avatarUrl || null,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt || null,
  };
}

/**
 * Finds the app profile for a Supabase user, creating or linking it on first sight.
 *
 * An existing profile with the same email is adopted only when Supabase says that email is
 * confirmed; otherwise anyone could register someone else's address and inherit their saved data.
 */
async function resolveProfile(authUser) {
  const now = new Date().toISOString();
  const fallbackName = authUser.name || authUser.email.split("@")[0];

  const linked = await users.findByAuthUserId(authUser.id);
  if (linked) {
    await users.touchLogin(linked.id, now);
    return { ...linked, lastLoginAt: now };
  }

  const sameEmail = await users.findByEmail(authUser.email);
  if (sameEmail && !sameEmail.authUserId) {
    if (!authUser.emailConfirmed) return null;
    const patch = {
      authUserId: authUser.id,
      name: authUser.name || sameEmail.name || fallbackName,
      avatarUrl: authUser.avatarUrl,
      emailVerified: true,
      lastLoginAt: now,
    };
    if (await users.linkAuthUser(sameEmail.id, patch)) {
      return { ...sameEmail, ...patch };
    }
    return resolveProfile(authUser);
  }
  if (sameEmail) return null; // that address belongs to a different Supabase user

  const created = {
    id: crypto.randomUUID(),
    authUserId: authUser.id,
    name: fallbackName,
    email: authUser.email,
    avatarUrl: authUser.avatarUrl,
    emailVerified: authUser.emailConfirmed,
    createdAt: now,
    lastLoginAt: now,
  };
  try {
    await users.insert(created);
  } catch (err) {
    // A parallel first request created the profile; use it.
    if (isDuplicateKeyError(err)) return resolveProfile(authUser);
    throw err;
  }
  return created;
}

async function requireAuth(req, res, next) {
  const auth = String(req.headers.authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice("Bearer ".length).trim() : "";
  if (!token) return failure(res, "Missing auth token", 401, undefined, req);

  try {
    const authUser = await getSupabaseUser(token);
    if (!authUser) return failure(res, "Invalid or expired auth token", 401, undefined, req);

    const profile = await resolveProfile(authUser);
    if (!profile) return failure(res, "This email is already registered to another account", 409, undefined, req);

    req.user = profile;
    req.authToken = token;
    return next();
  } catch (err) {
    console.error("Auth lookup error", err);
    return failure(res, "Unable to verify auth token", 500, undefined, req);
  }
}

// Signed in when a token is sent (a bad token is refused, not taken for a visitor); a visitor otherwise.
function optionalAuth(req, res, next) {
  if (req.headers.authorization) return requireAuth(req, res, next);
  return next();
}

// Signup, login, Google sign-in and password reset all happen in the browser against Supabase Auth.
// The backend only verifies the resulting session and keeps the app profile.
router.get("/me", requireAuth, async (req, res) => {
  return success(res, { user: sanitizeUser(req.user) }, 200, req);
});

// "Download my data": everything Kukkut keeps about the signed-in person, as a JSON file.
router.get("/me/export", requireAuth, async (req, res) => {
  try {
    const data = await account.exportFor(req.user);
    const exportedAt = new Date().toISOString();
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.setHeader("content-disposition", `attachment; filename="kukkut-my-data-${exportedAt.slice(0, 10)}.json"`);
    res.setHeader("cache-control", "no-store");
    return res.status(200).send(JSON.stringify({ app: "Kukkut", exportedAt, ...data }, null, 2));
  } catch (err) {
    console.error("Account export:", err?.message || err);
    return failure(res, "Could not prepare your data. Please try again.", 500, undefined, req);
  }
});

// "Delete my account": the person must type DELETE. See account.deleteFor for what is removed.
router.delete("/me", requireAuth, async (req, res) => {
  if (req.body?.confirm !== "DELETE") {
    return failure(res, "Type DELETE to confirm that your account and saved farms should be removed", 400, undefined, req);
  }
  try {
    const result = await account.deleteFor(req.user);
    forgetToken(req.authToken);
    console.log(JSON.stringify({ level: "info", type: "account-deleted", requestId: req.requestId, ...result }));
    return success(res, result, 200, req);
  } catch (err) {
    console.error("Account delete:", err?.message || err);
    return failure(res, "Could not delete the account. Please try again.", 500, undefined, req);
  }
});

module.exports = router;
module.exports.requireAuth = requireAuth;
module.exports.optionalAuth = optionalAuth;

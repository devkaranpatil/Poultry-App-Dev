const express = require("express");
const cors = require("cors");
const path = require("path");

const farmRoutes = require("./routes/farm");
const locationRoutes = require("./routes/location");
const healthRoutes = require("./routes/health");
const authRoutes = require("./routes/auth");
const configurationRoutes = require("./routes/configurations");
const batchRoutes = require("./routes/batches");
const { router: managerRoutes, workerRouter } = require("./routes/manager");
const aiRoutes = require("./routes/ai");
const voiceRoutes = require("./routes/voice");
const riskRoutes = require("./routes/risk");
const adminRoutes = require("./routes/admin");
const feedbackRoutes = require("./routes/feedback");
const { buildOpenApi, docsPage } = require("./docs/openapi");
const { requestMeta } = require("./middleware/requestMeta");
const { createRateLimiter } = require("./middleware/rateLimit");
const { success, failure } = require("./utils/response");
const { isSupabaseAuthConfigured } = require("./services/supabaseAuth");
const { createOriginCheck } = require("./utils/corsOrigin");

const app = express();
const pkg = require("./package.json");
const isProduction = String(process.env.NODE_ENV || "development").toLowerCase() === "production";

app.set("trust proxy", 1);
app.disable("x-powered-by");

const originCheck = createOriginCheck({
  origins: process.env.CORS_ORIGINS,
  previewSuffix: process.env.CORS_PREVIEW_SUFFIX,
  isProduction,
});

if (isProduction && originCheck.allowed.length === 0) {
  throw new Error("CORS_ORIGINS must be configured in production");
}

if (!isSupabaseAuthConfigured()) {
  if (isProduction) {
    throw new Error("SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be configured");
  }
  console.warn("Auth: SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY are not set; signed-in requests will fail.");
}

app.use(requestMeta);
app.use(
  createRateLimiter({
    windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000),
    max: Number(process.env.RATE_LIMIT_MAX || 120),
  })
);

// Served before CORS: static assets, and browsers send an Origin header on same-origin module scripts.
// 3D "API Studio": an animated broiler shed scene driven by live /api/health data.
app.use("/studio/vendor", express.static(path.join(__dirname, "node_modules", "three", "build")));
app.use("/studio", express.static(path.join(__dirname, "studio")));

app.use(
  cors({
    origin(origin, callback) {
      if (originCheck.isAllowed(origin)) {
        return callback(null, true);
      }
      const error = new Error("Not allowed by CORS");
      error.status = 403;
      return callback(error);
    },
    // The site is on another origin: without this the browser hides these headers from it, and "Download my data"
    // could not read the file name the API suggests.
    exposedHeaders: ["Content-Disposition", "X-Request-Id"],
  })
);

app.use(express.json({ limit: process.env.JSON_LIMIT || "1mb" }));

// Baseline security/perf headers without extra dependencies.
app.use((req, res, next) => {
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("x-frame-options", "SAMEORIGIN");
  res.setHeader("referrer-policy", "strict-origin-when-cross-origin");
  res.setHeader("cache-control", "no-store");
  // HTTPS only from now on (browsers ignore this over plain http, so local development is unaffected), and no
  // embedding of API responses by other sites. CORS fetches from the website are not affected by the CORP header.
  res.setHeader("strict-transport-security", "max-age=31536000; includeSubDomains");
  res.setHeader("cross-origin-resource-policy", "same-origin");
  next();
});

app.get("/", (req, res) => {
  return success(
    res,
    {
      message: "Backend is running",
      docsHint: "API reference at /api/docs (OpenAPI at /api/openapi.json)",
    },
    200,
    req
  );
});

app.get("/api/meta", (req, res) => {
  return success(
    res,
    {
      service: "farm-backend",
      version: pkg.version,
      environment: process.env.NODE_ENV || "development",
      rateLimit: {
        windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000),
        max: Number(process.env.RATE_LIMIT_MAX || 120),
      },
    },
    200,
    req
  );
});

// The API reference: OpenAPI built from the routes' own validators, and Swagger UI to read it.
const openApi = buildOpenApi();
app.get("/api/openapi.json", (req, res) => res.json(openApi));
app.get("/api/docs", (req, res) => res.type("html").send(docsPage));

app.use("/api/health", healthRoutes);
app.use("/api/location", locationRoutes);
app.use("/api/farm", farmRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/configurations", configurationRoutes);
app.use("/api/batches", batchRoutes);
app.use("/api/manager", managerRoutes);
app.use("/api/worker", workerRouter);
app.use("/api/ai", aiRoutes);
app.use("/api/voice", voiceRoutes);
app.use("/api/risk", riskRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/feedback", feedbackRoutes);

app.use((req, res) => {
  return failure(res, "Route not found", 404, { path: req.originalUrl }, req);
});

// Reports errors that become 5xx responses to Sentry (when SENTRY_DSN is set), then hands them on.
const { Sentry, monitoringEnabled } = require("./instrument");
if (monitoringEnabled) Sentry.setupExpressErrorHandler(app);

app.use((err, req, res, next) => {
  // Client errors raised by middleware (CORS rejection, malformed or oversized
  // JSON bodies) carry their own 4xx status and a message safe to return.
  const status = Number(err?.status || err?.statusCode);
  if (status >= 400 && status < 500) {
    const message = err.type === "entity.parse.failed" ? "Malformed JSON body" : err.message;
    return failure(res, message, status, undefined, req);
  }

  console.error("Server Error:", err);
  return failure(res, "Internal server error", 500, undefined, req);
});

module.exports = app;

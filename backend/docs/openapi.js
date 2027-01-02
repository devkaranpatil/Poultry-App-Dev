// The API's OpenAPI 3.1 description, served at /api/openapi.json and shown with Swagger UI at /api/docs.
// Request bodies are generated from the same zod schemas the routes validate with, so the docs cannot drift from
// what the API accepts. Responses are described by hand: every JSON answer is wrapped as { success, ..., meta }.
const { z } = require("zod");
const schemas = require("../validators/requestSchemas");
const { schema: feedbackBody } = require("../routes/feedback");
const { feedbackSchema: aiFeedbackBody } = require("../routes/ai");
const { schema: speakBody } = require("../routes/voice");
const pkg = require("../package.json");

function fromZod(schema) {
  const json = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" });
  delete json.$schema;
  return json;
}

const meta = {
  type: "object",
  properties: { timestamp: { type: "string", format: "date-time" }, requestId: { type: ["string", "null"] } },
};

/** A success answer: { success: true, ...fields, meta }. */
function ok(description, properties = {}) {
  return {
    description,
    content: {
      "application/json": {
        schema: { type: "object", properties: { success: { const: true }, ...properties, meta } },
      },
    },
  };
}

const errorResponse = (description) => ({ description, content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } });
const body = (schema, required = true) => ({ required, content: { "application/json": { schema } } });
const signedIn = [{ bearerAuth: [] }];

/* The farm manager. Every change answers with the farm as it is now. */
const inPath = (name, schema = { type: "string", format: "uuid" }) => ({ name, in: "path", required: true, schema });
const farmId = inPath("farmId");
const flockId = inPath("flockId");
const stockId = inPath("stockId");
const onDay = inPath("day", { type: "string", format: "date" });
const fromDay = inPath("fromDay", { type: "integer", description: "The first day of age of the vaccination in the schedule" });
const managerRoute = (summary, parameters, { schema, extra = {}, status = 200, security = signedIn, tag = "Farm manager" } = {}) => ({
  tags: [tag],
  summary,
  security,
  parameters,
  ...(schema ? { requestBody: body(fromZod(schema)) } : {}),
  responses: { [status]: ok("The farm as it is now"), ...(schema ? { 400: errorResponse("Invalid") } : {}), 401: errorResponse("Not signed in, or not on this farm any more"), 404: errorResponse("Not found"), ...extra },
});
const workerRoute = (summary, parameters, options = {}) => managerRoute(summary, parameters, { ...options, security: [{ workerKey: [] }], tag: "Farm worker" });
const managerPaths = {
  "/api/manager/{farmId}": { get: managerRoute("A saved farm's flocks, stock, workers and what needs attention", [farmId]) },
  "/api/manager/{farmId}/flocks": { post: managerRoute("Start a flock in a shed", [farmId], { schema: schemas.newFlockBody, status: 201, extra: { 409: errorResponse("The shed still has a flock") } }) },
  "/api/manager/{farmId}/flocks/{flockId}": { delete: managerRoute("Delete a flock and its days", [farmId, flockId]) },
  "/api/manager/{farmId}/flocks/{flockId}/close": { post: managerRoute("Close a flock when its birds are sold", [farmId, flockId], { schema: schemas.closeFlockBody }) },
  "/api/manager/{farmId}/flocks/{flockId}/days/{day}": { put: managerRoute("Write or correct a day of the last week", [farmId, flockId, onDay], { schema: schemas.flockDayBody }) },
  "/api/manager/{farmId}/flocks/{flockId}/vaccinations/{fromDay}": {
    put: managerRoute("Mark a vaccination as done today", [farmId, flockId, fromDay]),
    delete: managerRoute("Take the mark back", [farmId, flockId, fromDay]),
  },
  "/api/manager/{farmId}/stock": { post: managerRoute("Keep something in stock", [farmId], { schema: schemas.newStockBody, status: 201, extra: { 409: errorResponse("The farm already has a feed stock") } }) },
  "/api/manager/{farmId}/stock/{stockId}": {
    patch: managerRoute("Change the level to warn at", [farmId, stockId], { schema: schemas.stockLowBody }),
    delete: managerRoute("Stop keeping it", [farmId, stockId]),
  },
  "/api/manager/{farmId}/stock/{stockId}/moves": { post: managerRoute("Write what came in (more than 0) or was used (less than 0)", [farmId, stockId], { schema: schemas.stockMoveBody }) },
  "/api/manager/{farmId}/workers": { post: managerRoute("Invite a worker: answers once with the code of a link that works once, for 7 days", [farmId], { schema: schemas.newWorkerBody, status: 201 }) },
  "/api/manager/{farmId}/workers/{workerId}": { delete: managerRoute("Take a worker off the farm", [farmId, inPath("workerId")]) },
  "/api/worker/join": {
    post: {
      tags: ["Farm worker"],
      summary: "Join a farm with the code of an invitation; answers with this phone's key",
      requestBody: body(fromZod(schemas.joinBody)),
      responses: { 201: ok("Joined", { key: { type: "string" } }), 400: errorResponse("Invalid"), 410: errorResponse("The link has been used or is too old") },
    },
  },
  "/api/worker": { get: workerRoute("Today's work on the farm. Never a money figure", []) },
  "/api/worker/flocks/{flockId}/days/{day}": { put: workerRoute("Write or correct a day of the last week", [flockId, onDay], { schema: schemas.flockDayBody }) },
  "/api/worker/flocks/{flockId}/vaccinations/{fromDay}": {
    put: workerRoute("Mark a vaccination as done today", [flockId, fromDay]),
    delete: workerRoute("Take the mark back", [flockId, fromDay]),
  },
  "/api/worker/stock/{stockId}/moves": { post: workerRoute("Write what came in or was used", [stockId], { schema: schemas.stockMoveBody }) },
};

const shed = { type: "object", description: "A shed setup, as the workspace saves it (see SavedConfig).", additionalProperties: true };

const projectBody = {
  type: "object",
  properties: {
    config: shed,
    assumptions: { $ref: "#/components/schemas/Assumptions" },
    locale: { type: "string", enum: ["en", "hi", "mr"], description: "The answer's language; unknown values mean English." },
    noFarm: { type: "boolean", description: "Chat only: the question is asked with no farm open, so config is not read." },
  },
};

function buildOpenApi() {
  return {
    openapi: "3.1.0",
    info: {
      title: "Kukkut API",
      version: pkg.version,
      description: [
        "Plan a poultry farm in India and see whether it pays: the farm calculator, Monte Carlo risk, saved farms,",
        "the AI advisor and the account. Sign-in is with Supabase Auth: send the session's access token as",
        "`Authorization: Bearer <token>`. All answers are JSON except `/api/ai/chat`, which streams text.",
        "Limits: 120 requests a minute per IP across the API, plus tighter limits on the AI, risk and feedback routes",
        "(429 with a `retry-after` header).",
      ].join(" "),
      license: { name: "Source on GitHub", url: "https://github.com/devkaranpatil/Poultry-App-Dev" },
    },
    servers: [{ url: "https://kukkut-api.duckdns.org", description: "Production" }, { url: "http://localhost:5000", description: "Local" }],
    tags: [
      { name: "Farm", description: "The calculator. Public: reads no account data." },
      { name: "Risk", description: "Monte Carlo over prices, mortality, feed conversion, build cost and outbreaks." },
      { name: "Saved farms", description: "The signed-in person's saved setups." },
      { name: "AI", description: "The advisor, answering from official documents and the farm's own figures." },
      { name: "Farm manager", description: "Flocks, daily entries, vaccinations, stock and workers of a saved farm. Only its owner." },
      { name: "Farm worker", description: "The same work from a worker's phone, without money figures." },
      { name: "Account", description: "Profile, download my data, delete my account (DPDP)." },
      { name: "Feedback", description: "The in-app feedback form." },
      { name: "Admin", description: "The owner's page. Only confirmed emails in ADMIN_EMAILS; everyone else gets 403." },
      { name: "System", description: "Health and reference data." },
    ],
    components: {
      securitySchemes: { workerKey: { type: "apiKey", in: "header", name: "Authorization", description: "\"Worker <key>\": the key a phone got from /api/worker/join." }, bearerAuth: { type: "http", scheme: "bearer", description: "A Supabase Auth access token." } },
      schemas: {
        Error: {
          type: "object",
          properties: { success: { const: false }, message: { type: "string" }, meta },
          required: ["success", "message"],
        },
        Assumptions: fromZod(schemas.poultryAssumptions),
        SavedConfig: fromZod(schemas.saveConfigurationBody),
        SavedDesign: fromZod(schemas.configurationDesignBody),
        CalculateRequest: fromZod(schemas.poultryCalculateRequest),
        PlanRequest: fromZod(schemas.farmPlanRequest),
        RiskRequest: fromZod(schemas.poultryRiskRequest),
        Feedback: fromZod(feedbackBody),
        Speak: fromZod(speakBody),
        AnswerVote: fromZod(aiFeedbackBody),
        ChatMessage: {
          type: "object",
          properties: { role: { type: "string", enum: ["user", "assistant"] }, content: { type: "string", maxLength: schemas.MAX_MESSAGE_CHARS } },
          required: ["content"],
        },
      },
    },
    paths: {
      "/api/health": {
        get: { tags: ["System"], summary: "Is the API up, and is the database connected", responses: { 200: ok("Up"), 503: errorResponse("The database is down") } },
      },
      "/api/location/states-districts": {
        get: { tags: ["System"], summary: "States and districts for the location pickers", responses: { 200: ok("The list") } },
      },
      "/api/farm/calculate": {
        post: {
          tags: ["Farm"],
          summary: "Cost, flock, earnings, schemes, loan and siting for one shed",
          description: "Every figure comes from the poultry calculator, with NABARD 2023-24 unit costs and each price's source.",
          requestBody: body({ $ref: "#/components/schemas/CalculateRequest" }),
          responses: { 200: ok("The calculation", { data: { type: "object" } }), 400: errorResponse("An invalid setup") },
        },
      },
      "/api/farm/calculate-area": {
        post: {
          tags: ["Farm"],
          summary: "Floor area from length and width",
          requestBody: body({ type: "object", properties: { length: { type: "number" }, width: { type: "number" } }, required: ["length", "width"] }),
          responses: { 200: ok("The area in square metres", { area: { type: "number" } }), 400: errorResponse("Not positive numbers") },
        },
      },
      "/api/farm/plan": {
        post: {
          tags: ["Farm"],
          summary: "Plan a farm from the farmer's goals: birds, money and loan, monthly income, land",
          description: "Runs the poultry calculator at candidate flock sizes and returns the farm that fits, its sheds and section costs, and any goal it cannot meet (as codes).",
          requestBody: body({ $ref: "#/components/schemas/PlanRequest" }),
          responses: { 200: ok("The plan", { data: { type: "object" } }), 400: errorResponse("Invalid answers") },
        },
      },
      "/api/farm/bargain": {
        post: {
          tags: ["Farm"],
          summary: "What a wish in plain words does to the farm (\"fewer birds, but keep the profit\")",
          description: "Reads the wish by rules, in English, Hindi or Marathi, and returns up to three changed farms with their figures. Words that ask for no change answer kind \"unclear\".",
          requestBody: body({ type: "object", required: ["text", "config"], properties: { text: { type: "string", maxLength: 500 }, config: { type: "object" }, assumptions: { type: "object" }, land: { type: "object" } } }),
          responses: { 200: ok("The changed farms"), 400: errorResponse("Invalid setup or text") },
        },
      },
      "/api/farm/say": {
        post: {
          tags: ["Farm"],
          summary: "What the guide does with the farmer's words: change the farm, offer farms, or ask",
          description: "Reads an order or a goal by rules, in English, Hindi, Marathi or Hinglish. Answers kind \"do\" (actions from shared/farm-actions.json), \"offer\" (up to three farms), \"ask\" (a question; send it back as question with the next words) or \"unclear\". A goal comes with talk, what is wanted and ruled out so far: send it back too, with the farm on offer as talk.shown. Nothing is stored.",
          requestBody: body({ type: "object", required: ["text", "config"], properties: { text: { type: "string", maxLength: 500 }, config: { type: "object" }, assumptions: { type: "object" }, loanTerms: { type: "object" }, land: { type: "object" }, question: { type: "object" }, talk: { type: "object" } } }),
          responses: { 200: ok("What to do"), 400: errorResponse("Invalid setup or text") },
        },
      },
      "/api/farm/compare": {
        post: {
          tags: ["Farm"],
          summary: "The farm beside one other design (more birds, another shed, bird, farming model, feeding or roof)",
          description: "Builds the other design by the same rules as a what-if question and returns its setup, assumptions and full calculation.",
          requestBody: body({
            type: "object",
            properties: {
              config: { type: "object" },
              assumptions: { type: "object" },
              change: {
                type: "object",
                properties: {
                  birds: { type: "integer", minimum: 10, maximum: 200000 },
                  birdType: { type: "string" },
                  housingSystem: { type: "string" },
                  farmingModel: { type: "string" },
                  feedingSystem: { type: "string" },
                  roofSheet: { type: "string" },
                },
              },
            },
            required: ["config", "change"],
          }),
          responses: { 200: ok("The other design", { data: { type: "object" } }), 400: errorResponse("No change, or a design that cannot be built") },
        },
      },
      "/api/risk/simulate": {
        post: {
          tags: ["Risk"],
          summary: "Monte Carlo risk for one shed",
          requestBody: body({ $ref: "#/components/schemas/RiskRequest" }),
          responses: {
            200: ok("Profit and payback percentiles and the chance of a loss"),
            400: errorResponse("An invalid setup"),
            422: errorResponse("The shed holds no birds"),
            429: errorResponse("Too many simulations"),
          },
        },
      },
      "/api/configurations": {
        get: { tags: ["Saved farms"], summary: "The person's saved farms", security: signedIn, responses: { 200: ok("Saved farms"), 401: errorResponse("Not signed in") } },
        post: {
          tags: ["Saved farms"],
          summary: "Save a farm (with an id: a new farm, its name numbered if taken; without: the farm with the same name is overwritten)",
          security: signedIn,
          requestBody: body({ $ref: "#/components/schemas/SavedConfig" }),
          responses: { 200: ok("Updated"), 201: ok("Created"), 400: errorResponse("Invalid"), 401: errorResponse("Not signed in") },
        },
      },
      "/api/configurations/{id}": {
        put: {
          tags: ["Saved farms"],
          summary: "Autosave a farm's design, prices and loan",
          security: signedIn,
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          requestBody: body({ $ref: "#/components/schemas/SavedDesign" }),
          responses: { 200: ok("Saved"), 400: errorResponse("Invalid"), 401: errorResponse("Not signed in"), 404: errorResponse("Not found"), 409: errorResponse("Changed somewhere else since baseUpdatedAt") },
        },
        patch: {
          tags: ["Saved farms"],
          summary: "Rename a saved farm and change its description",
          security: signedIn,
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          requestBody: body({ type: "object", required: ["name", "description"], properties: { name: { type: "string", maxLength: 120 }, description: { type: "string", maxLength: 500 } } }),
          responses: { 200: ok("Updated"), 400: errorResponse("Invalid"), 401: errorResponse("Not signed in"), 404: errorResponse("Not found"), 409: errorResponse("Name already used") },
        },
        delete: {
          tags: ["Saved farms"],
          summary: "Delete a saved farm",
          security: signedIn,
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          responses: { 200: ok("Deleted"), 401: errorResponse("Not signed in"), 404: errorResponse("Not found") },
        },
      },
      "/api/batches": {
        get: { tags: ["Batches"], summary: "The batches the person logged after building", security: signedIn, responses: { 200: ok("Logged batches"), 401: errorResponse("Not signed in") } },
        post: {
          tags: ["Batches"],
          summary: "Log one batch: day placed, chicks, deaths, feed, what was sold and what it cost",
          security: signedIn,
          requestBody: body({
            type: "object",
            properties: {
              placedOn: { type: "string", format: "date" },
              birdsPlaced: { type: "integer", minimum: 1, maximum: 1000000 },
              deaths: { type: "integer", minimum: 0 },
              feedKg: { type: "number", minimum: 0 },
              soldKg: { type: "number", minimum: 0 },
              eggs: { type: "integer", minimum: 0 },
              moneyInInr: { type: "number", minimum: 0 },
              costsInr: { type: "number", minimum: 0 },
              notes: { type: "string", maxLength: 500 },
            },
            required: ["placedOn", "birdsPlaced"],
          }),
          responses: { 201: ok("Logged"), 400: errorResponse("Invalid"), 401: errorResponse("Not signed in") },
        },
      },
      "/api/batches/{id}": {
        delete: {
          tags: ["Batches"],
          summary: "Delete a logged batch",
          security: signedIn,
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          responses: { 200: ok("Deleted"), 401: errorResponse("Not signed in"), 404: errorResponse("Not found") },
        },
      },
      ...managerPaths,
      "/api/ai/status": {
        get: { tags: ["AI"], summary: "Is the advisor available, and how far the document search has loaded", responses: { 200: ok("Status") } },
      },
      "/api/ai/chat": {
        post: {
          tags: ["AI"],
          summary: "Ask the advisor (streams the answer as text)",
          description: [
            "The answer streams as text/plain. It ends with a sources marker followed by JSON: the cited documents,",
            "figures found in neither the sources nor the project, which model answered and, for a saved answer, its",
            "cache id (for a 👍/👎). A first question may be served from the answer cache. Counted against the",
            "person's daily limit.",
          ].join(" "),
          security: signedIn,
          requestBody: body({
            allOf: [
              projectBody,
              {
                type: "object",
                properties: { messages: { type: "array", minItems: 1, maxItems: schemas.MAX_CHAT_TURNS, items: { $ref: "#/components/schemas/ChatMessage" } } },
                required: ["messages"],
              },
            ],
          }),
          responses: {
            200: { description: "The streamed answer", content: { "text/plain": { schema: { type: "string" } } } },
            400: errorResponse("No question"),
            401: errorResponse("Not signed in"),
            429: errorResponse("The daily limit is reached; the message says when it resets"),
            503: errorResponse("The advisor is not available"),
          },
        },
      },
      "/api/ai/advisor": {
        post: {
          tags: ["AI"],
          summary: "A review of the whole project: verdict, strengths, risks, recommendations",
          security: signedIn,
          requestBody: body(projectBody),
          responses: { 200: ok("The review", { report: { type: "object" }, model: { type: "string" }, sources: { type: "array" } }), 401: errorResponse("Not signed in"), 429: errorResponse("Limit reached") },
        },
      },
      "/api/ai/orders": {
        post: {
          tags: ["AI"],
          summary: "An order the rules could not read, as actions from the same list, or \"unclear\"",
          security: signedIn,
          requestBody: body({ type: "object", required: ["text"], properties: { text: { type: "string", maxLength: 500 } } }),
          responses: { 200: ok("The actions"), 400: errorResponse("No text"), 401: errorResponse("Not signed in"), 429: errorResponse("Limit reached") },
        },
      },
      "/api/ai/feedback": {
        post: {
          tags: ["AI"],
          summary: "👍 or 👎 on a saved answer (👎 takes it out of the cache and onto the admin review list)",
          security: signedIn,
          requestBody: body({ $ref: "#/components/schemas/AnswerVote" }),
          responses: { 200: ok("Recorded", { updated: { type: "boolean" } }), 400: errorResponse("Invalid"), 401: errorResponse("Not signed in") },
        },
      },
      "/api/voice": {
        get: {
          tags: ["AI"],
          summary: "The guide's voices for a language (none when no voice service is set up)",
          parameters: [{ name: "language", in: "query", schema: { type: "string", enum: ["en", "hi", "mr"] } }],
          responses: { 200: ok("Voices", { enabled: { type: "boolean" }, voices: { type: "array", items: { type: "object" } }, hears: { type: "boolean", description: "Whether /api/voice/transcribe works here" } }) },
        },
      },
      "/api/voice/speak": {
        post: {
          tags: ["AI"],
          summary: "A line read out by one of the guide's voices, as MP3",
          security: signedIn,
          requestBody: body({ $ref: "#/components/schemas/Speak" }),
          responses: {
            200: { description: "The audio", content: { "audio/mpeg": { schema: { type: "string", format: "binary" } } } },
            400: errorResponse("Invalid"),
            401: errorResponse("Not signed in"),
            429: errorResponse("Too many lines"),
            503: errorResponse("No voice set up, its allowance used up, or the service is down"),
          },
        },
      },
      "/api/voice/transcribe": {
        post: {
          tags: ["AI"],
          summary: "What the farmer said, written down on this server (at most 31 seconds; not kept)",
          parameters: [{ name: "language", in: "query", required: true, schema: { type: "string", enum: ["en", "hi", "mr"] } }],
          requestBody: {
            required: true,
            description: "16-bit little-endian mono samples at 16 kHz",
            content: { "application/octet-stream": { schema: { type: "string", format: "binary" } } },
          },
          responses: {
            200: ok("The words; empty when nobody spoke", { text: { type: "string" } }),
            400: errorResponse("Invalid"),
            413: errorResponse("Too long"),
            429: errorResponse("Too many recordings"),
            503: errorResponse("Not set up, or too busy"),
          },
        },
      },
      "/api/auth/me": {
        get: { tags: ["Account"], summary: "The signed-in person's profile", security: signedIn, responses: { 200: ok("Profile", { user: { type: "object" } }), 401: errorResponse("Not signed in") } },
        delete: {
          tags: ["Account"],
          summary: "Delete my account: saved farms, AI usage, feedback, the profile and the sign-in",
          security: signedIn,
          requestBody: body({ type: "object", properties: { confirm: { const: "DELETE" } }, required: ["confirm"] }),
          responses: {
            200: ok("Deleted", { profileDeleted: { type: "boolean" }, signInDeleted: { type: "boolean" } }),
            400: errorResponse("DELETE was not typed"),
            401: errorResponse("Not signed in"),
          },
        },
      },
      "/api/auth/me/export": {
        get: {
          tags: ["Account"],
          summary: "Download my data (a JSON file)",
          security: signedIn,
          responses: { 200: { description: "Profile, saved farms, AI usage and feedback", content: { "application/json": { schema: { type: "object" } } } }, 401: errorResponse("Not signed in") },
        },
      },
      "/api/feedback": {
        post: {
          tags: ["Feedback"],
          summary: "Send feedback (signed in or not)",
          description: "With a token the message is linked to the account; a bad token is refused. Five messages per 10 minutes per IP.",
          security: [{}, { bearerAuth: [] }],
          requestBody: body({ $ref: "#/components/schemas/Feedback" }),
          responses: { 201: ok("Received", { id: { type: "string", format: "uuid" } }), 400: errorResponse("Invalid"), 401: errorResponse("Bad token"), 429: errorResponse("Too many") },
        },
      },
      "/api/admin/overview": {
        get: {
          tags: ["Admin"],
          summary: "People, farms, AI use, cache hit rate, most-asked questions, the 👎 review list and feedback",
          security: signedIn,
          responses: { 200: ok("The overview", { overview: { type: "object" } }), 401: errorResponse("Not signed in"), 403: errorResponse("Not an administrator") },
        },
      },
      "/api/admin/review/{id}": {
        post: {
          tags: ["Admin"],
          summary: "Restore or discard a 👎 answer",
          security: signedIn,
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          requestBody: body({ type: "object", properties: { action: { type: "string", enum: ["restore", "discard"] } }, required: ["action"] }),
          responses: { 200: ok("Done"), 403: errorResponse("Not an administrator"), 404: errorResponse("Not found") },
        },
      },
    },
  };
}

// Swagger UI from a pinned CDN build; the page only reads /api/openapi.json.
const SWAGGER_VERSION = "5.17.14";
const docsPage = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kukkut API</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@${SWAGGER_VERSION}/swagger-ui.css">
<style>body{margin:0;background:#fff}</style>
</head>
<body>
<div id="docs"></div>
<script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@${SWAGGER_VERSION}/swagger-ui-bundle.js" crossorigin="anonymous"></script>
<script>window.ui = SwaggerUIBundle({ url: "/api/openapi.json", dom_id: "#docs", deepLinking: true, tryItOutEnabled: false });</script>
</body>
</html>`;

module.exports = { buildOpenApi, docsPage };

---
name: backend-architecture
description: Enforces the project's scalable Express + Mongoose backend folder structure, layering, API versioning, naming conventions, and testing layout (modeled after Secure Vault/server). Use whenever creating or modifying any folder or file inside `backend/`.
---

# Backend Architecture & Folder Structure Standard

Whenever creating or modifying any folder or file inside `backend/`, follow this layered, versioned architecture and naming convention.

## Core Scope Rule (No Unused Scaffolding)

- **Only create what is needed now**: `video-transcoder` is a simple project. Do **not** pre-create auth, user, CSRF, reCAPTCHA, email notification, `v2`, or other folders/files that are not part of the current requirement.
- Use the structure below as a **placement and naming guide** for the features we actually build—every file we do create goes into its proper layer, while unused layers/files stay omitted until needed.

## Top-Level `backend/` Layout

```text
backend/
├── server.js                 # HTTP server entrypoint, env/instrumentation bootstrap, worker lifecycle, graceful shutdown
├── package.json
├── vitest.config.js          # Test runner configuration
├── Dockerfile
├── .dockerignore
├── .env.example
├── .env.development
├── .env.production
├── scripts/                  # One-off maintenance or operational scripts
├── src/
│   ├── app.js                # Express app setup (security, CORS, parsers, logging, health, rate limit, CSRF, routes, errorHandler)
│   ├── config/               # Constants, fail-fast env validation (validateSetup.js), rateLimiters.js, redisKeys.js, instrument.js
│   ├── db/                   # Database & cache clients (connection.js for MongoDB, redis.js)
│   ├── models/               # Mongoose schemas (<entity>.model.js)
│   ├── routes/
│   │   ├── index.js          # Mounts versioned API routers (/api/v1, /api/v2, ...)
│   │   └── api/
│   │       └── v1/
│   │           ├── index.js  # Mounts v1 feature routes
│   │           └── <feature>.route.js
│   ├── controllers/
│   │   └── v1/
│   │       └── <feature>.controller.js
│   ├── services/
│   │   ├── v1/
│   │   │   └── <feature>.service.js
│   │   └── <domain>/         # Cross-cutting / async queue & worker services (e.g. transcoding, notification)
│   │       ├── index.js
│   │       ├── jobDispatcher.js
│   │       └── bullmq/       # Queue producers and workers (producer.js, worker.js)
│   ├── middlewares/          # <name>.middleware.js (auth, validate, errorHandler, rateLimiter, httpLogger, etc.)
│   ├── lib/                  # Shared infrastructure & schemas (logger.js, schemas.js with Zod, time.js)
│   ├── utils/                # Pure reusable helpers (ApiError.js, asyncHandler.utils.js, response.utils.js, *.utils.js)
│   └── data/                 # Static/seed/demo data
└── tests/
    ├── setup.js
    ├── integration/          # End-to-end API tests (<feature>.api.test.js, health.test.js)
    └── unit/                 # Mirrors src/ (config/, db/, lib/, middlewares/, services/, utils/)
```

## Layering & Scalability Rules

1. **Strict Separation of Concerns**:
   - **Routes (`src/routes/api/v<N>/<feature>.route.js`)**: Wire HTTP verbs/paths, auth/rate-limit/validation middlewares, and controller methods. Zero business logic.
   - **Controllers (`src/controllers/v<N>/<feature>.controller.js`)**: Thin HTTP adapters wrapped in `asyncHandler`. Extract validated `req` data, call the corresponding `services/v<N>` function, and return via `response(res, statusCode, message, payload)`.
   - **Services (`src/services/v<N>/<feature>.service.js`)**: Contain all business logic and database/queue calls. Never import or depend on Express `req`/`res`; throw `ApiError(statusCode, message)` for domain errors.
   - **Models (`src/models/<entity>.model.js`)**: Mongoose schemas, indexes, and model definitions only.
   - **Background Workers & Queues (`src/services/<domain>/`)**: Isolate long-running or async jobs (e.g., video transcoding, notifications) behind a `jobDispatcher.js` / `index.js` facade with `producer.js` and `worker.js`, started and gracefully shut down in `server.js`.

2. **API Versioning**:
   - Version routes, controllers, and domain services (`v1`, `v2`, ...) so breaking changes never disrupt existing clients.

3. **Standardized Error, Validation & Response Handling**:
   - Wrap async controllers with `asyncHandler`.
   - Throw `ApiError(statusCode, message)` for operational errors; let the centralized `errorHandler.middleware.js` format and log all errors.
   - Validate request inputs with Zod schemas in `src/lib/schemas.js` via `validate.middleware.js`.
   - Return all API responses through `response(res, statusCode, message, payload)` (`{ success, message, payload }`).

4. **Fail-Fast Config & Observability**:
   - Validate required environment variables at startup in `src/config/validateSetup.js`.
   - Use structured logging (`src/lib/logger.js` + `httpLogger.middleware.js`) rather than `console.log`.

5. **File Naming Conventions**:
   - Routes: `<feature>.route.js`
   - Controllers: `<feature>.controller.js`
   - Services: `<feature>.service.js`
   - Models: `<entity>.model.js`
   - Middlewares: `<name>.middleware.js`
   - Utils: `<name>.utils.js` (except `ApiError.js`)
   - Tests: `<target>.test.js` / `<feature>.api.test.js`

6. **Testing Parity**:
   - Every new service, middleware, config helper, or utility should have a matching unit test under `tests/unit/<layer>/`, and new endpoints should have integration tests under `tests/integration/`.

# CacheGrid - Sprint 1 Implementation

> Historical Node.js prototype guide. The active backend is Java/Spring Boot;
> see the root README and `03_BACKEND_MODULES_AND_CONTRACTS.md` for current setup.

## Sprint Goal

Build the first working version of **CacheGrid's Cache Node**.

By the end of Sprint 1, a single Node.js cache node should be able to:

-   Start successfully on its configured port.
-   Accept key-value data.
-   Retrieve cached values.
-   Delete cached values.
-   Keep data in memory without using Redis or a database.
-   Return sensible responses for cache hits and missing keys.
-   Have a clean project structure that can later support TTL, eviction
    policies, clustering, replication, rate limiting, and monitoring.

> **Important:** Sprint 1 is intentionally limited to the core cache
> engine. Do not implement LRU, LFU, TTL, replication, distributed
> routing, rate limiting, WebSockets, or the frontend in this sprint.

------------------------------------------------------------------------

# 1. Project Context

CacheGrid is being designed as a distributed in-memory data platform.

The eventual architecture will contain:

``` text
                    Frontend
                       |
                       v
                 Gateway Service
                       |
              +--------+--------+
              |        |        |
              v        v        v
           Node 1    Node 2    Node 3
              |        |        |
              +--------+--------+
                    Replication
```

Sprint 1 focuses only on:

``` text
                Cache Node
                    |
          +---------+---------+
          |                   |
     REST Routes        Cache Service
                              |
                              v
                     In-Memory Storage
```

------------------------------------------------------------------------

# 2. Technology

Use the existing project configuration:

-   Node.js 22 or newer
-   Express 5
-   npm workspaces
-   ES modules (`"type": "module"`)
-   Built-in `node:test` test runner
-   Supertest for HTTP route tests
-   JavaScript `Map`

No external cache/database should be used.

The cache itself must be implemented by us.

------------------------------------------------------------------------

# 3. Current npm Structure

The backend is an npm workspace:

``` text
backend/
├── package.json
└── cache-node/
    ├── package.json
    ├── src/
    └── test/
```

The workspace root delegates `start`, `dev` and `test` scripts to the
`cache-node` package. Only `cache-node` is part of Sprint 1 implementation.

------------------------------------------------------------------------

# 4. Cache Node Configuration

Configure the cache node to run on its assigned port.

Example:

``` bash
PORT=8000
CACHE_NODE_ID=node-1
```

On Windows PowerShell:

``` powershell
$env:PORT=8000
npm start
```

The defaults live in `src/config.js` and fall back to port `8000` and node
ID `node-1` when the environment variables are absent.

Expose a simple health endpoint and an actuator-compatible health endpoint
for future gateway checks. The exact configuration can be adjusted if the
port changes later.

------------------------------------------------------------------------

# 5. Source Structure

Create a clean structure under `cache-node/src`:

``` text
src/
├── app.js
├── server.js
├── config.js
├── errors.js
├── middleware/
│   └── error-handler.js
├── routes/
│   ├── cache.routes.js
│   └── health.routes.js
└── services/
    └── cache.service.js
```

### Responsibilities

### `routes`

Responsible only for HTTP/API concerns.

It should:

-   Receive requests.
-   Validate request data.
-   Call the service layer.
-   Return HTTP responses.

It should **not** contain cache implementation logic.

### `services`

Responsible for the cache itself.

It should:

-   Store values.
-   Retrieve values.
-   Delete values.
-   Determine whether a key exists.
-   Maintain cache statistics if implemented during Sprint 1.

### `middleware`

Maps application errors to stable HTTP responses so missing keys and
invalid input never produce unnecessary `500` responses.

`app.js` builds the Express application without listening on a port.
`server.js` opens the port and handles shutdown signals.

------------------------------------------------------------------------

# 6. Cache Storage

Use an in-memory JavaScript `Map`.

``` js
const store = new Map();
```

The cache should conceptually look like:

``` text
Key             Value
-----------------------------
user:101        Sambhav
user:102        Alice
product:55      Laptop
```

The cache must not depend on:

-   Redis
-   PostgreSQL
-   MySQL
-   MongoDB
-   Filesystem persistence

Data is intentionally lost when the cache node shuts down.

That is acceptable for Sprint 1.

------------------------------------------------------------------------

# 7. Cache Entry

Create a model representing one cached item.

At minimum, a cache entry should contain:

``` text
key
value
```

Example:

``` json
{
  "key": "user:101",
  "value": "Sambhav"
}
```

The Sprint 1 implementation returns a plain object `{ key, value }` from
the service. Keep the model simple in Sprint 1.

Future fields such as:

``` text
createdAt
expiresAt
accessCount
lastAccessedAt
version
```

will be introduced in later sprints when TTL, LFU, LRU, and replication
are implemented.

------------------------------------------------------------------------

# 8. API Design

The first version of the API should support three core operations.

## 8.1 PUT / Store

### Endpoint

``` http
POST /cache
```

The API should accept a key and value and store them in the cache.

Example request:

``` text
POST /cache?key=user:101&value=Sambhav
```

Expected result: `201 Created`

``` json
{
  "key": "user:101",
  "value": "Sambhav"
}
```

### Behaviour

If the key does not exist:

``` text
Create new entry
```

If the key already exists:

``` text
Replace existing value
```

------------------------------------------------------------------------

# 9. GET / Retrieve

### Endpoint

``` http
GET /cache/{key}
```

Example:

``` http
GET /cache/user:101
```

Expected successful response:

``` json
{
  "key": "user:101",
  "value": "Sambhav"
}
```

### Cache Hit

If the key exists:

``` text
Cache Hit
```

Return the stored entry.

### Cache Miss

If the key does not exist, return an appropriate response instead of
causing a server error.

A good implementation should use an appropriate HTTP status such as:

``` http
404 Not Found
```

The exact response body can be designed during implementation.

------------------------------------------------------------------------

# 10. DELETE / Remove

### Endpoint

``` http
DELETE /cache/{key}
```

Example:

``` http
DELETE /cache/user:101
```

If the key exists:

``` text
Delete the entry
```

Return `204 No Content`.

If it does not exist:

``` text
Return an appropriate not-found response
```

------------------------------------------------------------------------

# 11. Health Endpoint

Create a simple endpoint to confirm that the service is running.

### Endpoint

``` http
GET /health
```

Example response:

``` text
Cache Node is running
```

This is mainly useful during development and later during distributed
node health checks.

------------------------------------------------------------------------

# 12. Actuator-Compatible Health

Keep the actuator-style health path as a compatibility endpoint so the
future gateway and Compose health checks can use either form.

### Endpoint

``` http
GET /actuator/health
```

Expected response:

``` json
{
  "status": "UP"
}
```

This endpoint will become important later when the gateway needs to
determine whether a cache node is healthy.

------------------------------------------------------------------------

# 13. Service Layer Responsibilities

`CacheService` should expose operations conceptually equivalent to:

``` text
put(key, value)
get(key)
delete(key)
exists(key)
size()
clear()
```

The routes should call these methods rather than directly accessing the
`Map`.

This separation is important because the storage implementation will
become much more sophisticated later.

For example:

``` text
Sprint 1:

Routes
    |
CacheService
    |
Map


Later:

Routes
    |
CacheService
    |
Eviction Manager
    |
TTL Manager
    |
Replication Manager
    |
Storage
```

------------------------------------------------------------------------

# 14. Concurrency Requirement

Node.js runs JavaScript on a single event-loop thread, so a plain `Map`
is sufficient for the Sprint 1 in-memory store. Multiple HTTP requests
can still be in flight at the same time, so:

-   Keep each cache mutation inside one synchronous service method.
-   Do not split a read-modify-write across `await` boundaries.
-   Avoid blocking CPU-heavy loops in request handlers.
-   Keep future TTL cleanup and eviction work bounded.

You should understand why a synchronous, single-owner service is used
rather than simply copying the implementation.

------------------------------------------------------------------------

# 15. Validation

Add basic validation for API inputs.

At minimum:

-   Key must not be null.
-   Key must not be empty or whitespace.
-   Value should not be null.

Think about what should happen when a client sends:

``` text
key = ""
```

or:

``` text
key = null
```

The API should return a proper client error instead of allowing invalid
data into the cache.

------------------------------------------------------------------------

# 16. Error Handling

The API should distinguish between:

### Successful request

``` text
200 OK
201 Created
204 No Content
```

### Invalid request

``` text
400 Bad Request
```

### Missing key

``` text
404 Not Found
```

Do not allow missing keys or invalid input to produce unnecessary
`500 Internal Server Error` responses.

Use a central Express error-handling middleware so route handlers can
throw typed errors such as `InvalidInputError` and `KeyNotFoundError`.

------------------------------------------------------------------------

# 17. Testing Requirements

Before considering Sprint 1 complete, manually test all basic
operations.

## Health

``` text
GET /health
```

Expected:

``` text
Cache Node is running
```

## Actuator-compatible health

``` text
GET /actuator/health
```

Expected:

``` json
{
  "status": "UP"
}
```

## Store

``` text
POST /cache?key=user:101&value=Sambhav
```

Expected: `201 Created`

## Retrieve Existing Key

``` text
GET /cache/user:101
```

Expected:

``` json
{
  "key": "user:101",
  "value": "Sambhav"
}
```

## Retrieve Missing Key

``` text
GET /cache/does-not-exist
```

Expected:

``` text
404 Not Found
```

## Update Existing Key

Store:

``` text
user:101 = Sambhav
```

Then store:

``` text
user:101 = Sambhav Tripathi
```

A subsequent GET should return:

``` text
Sambhav Tripathi
```

## Delete

``` text
DELETE /cache/user:101
```

Then:

``` text
GET /cache/user:101
```

should result in:

``` text
404 Not Found
```

## Automated tests

``` bash
cd backend
npm test
```

The suite covers the cache service, route validation, missing keys,
updates, deletes, parallel writes and both health endpoints.

------------------------------------------------------------------------

# 18. Suggested Testing Tool

Use whichever API client you prefer:

-   Postman
-   IntelliJ HTTP Client
-   curl
-   Bruno
-   `node --test` with Supertest for automated route tests

The important part is that you test the API independently from the
future frontend.

------------------------------------------------------------------------

# 19. Code Quality Requirements

Keep the implementation simple, but follow proper backend structure.

### Do

-   Keep the Express app factory in `app.js` and the listener in
    `server.js`.
-   Keep routes thin.
-   Put cache logic in the service.
-   Use meaningful module and function names.
-   Use appropriate HTTP status codes.
-   Keep models separate from services.
-   Keep the cache implementation independent from HTTP.

### Avoid

-   Putting the `Map` inside a route handler.
-   Writing all logic in one file.
-   Using mutable global state unnecessarily.
-   Connecting to Redis.
-   Connecting to a database.
-   Implementing future features prematurely.
-   Adding a framework heavier than Express for this small surface.

------------------------------------------------------------------------

# 20. Sprint 1 Definition of Done

Sprint 1 is complete when all of the following are true:

-   [ ] Cache Node starts successfully.
-   [ ] Cache Node runs on its configured port.
-   [ ] `/health` works.
-   [ ] `/actuator/health` returns `UP`.
-   [ ] A key-value pair can be stored.
-   [ ] A stored value can be retrieved.
-   [ ] An existing value can be updated.
-   [ ] A value can be deleted.
-   [ ] Missing keys are handled correctly.
-   [ ] Invalid input is rejected appropriately.
-   [ ] Cache storage uses an in-memory `Map`.
-   [ ] Route and service responsibilities are separated.
-   [ ] The service does not use Redis or a database.
-   [ ] Basic API testing has been completed.
-   [ ] Code is committed to Git.

------------------------------------------------------------------------

# 21. Git Commit

Once Sprint 1 is complete, create a meaningful commit.

Example:

``` bash
git add .
git commit -m "feat(cache-node): implement core in-memory cache"
```

Do not commit generated artifacts such as:

``` text
node_modules/
coverage/
dist/
```

Make sure the project's `.gitignore` handles Node.js build output and
environment files.

------------------------------------------------------------------------

# 22. What Sprint 1 Deliberately Does NOT Include

Do not implement these yet:

``` text
LRU
LFU
TTL
Replication
Sharding
Consistent Hashing
Gateway
Rate Limiting
Node Discovery
Failover
WebSockets
Prometheus
Grafana
Docker cluster
React Dashboard
```

These are future milestones.

The goal of Sprint 1 is to create a **clean, working foundation** that
those features can be built on without rewriting the entire project.

------------------------------------------------------------------------

# Sprint 1 Deliverable

At the end of Sprint 1, the repository should demonstrate:

``` text
Client
  |
  v
Cache Node (Express)
  |
  v
CacheService
  |
  v
Map
```

with working:

``` text
POST   /cache
GET    /cache/{key}
DELETE /cache/{key}
GET    /health
GET    /actuator/health
```

This is the first building block of the eventual distributed CacheGrid
platform.

# Full-Stack CRUD Interview Questions and Answers

These questions describe the implementation in this project. The app uses HTML and browser JavaScript, a Node.js/Express API, CORS middleware, `mysql2`, and a MySQL database.

## 1. What does CRUD mean, and how does this application implement it?

CRUD means **Create, Read, Update, Delete**. The browser sends `POST /api/register`, `GET /api/users`, `PUT /api/users/:id`, and `DELETE /api/users/:id` requests. Express validates and handles each request, and parameterized `mysql2` statements persist the corresponding change in MySQL.

## 2. How does form data travel from the browser to the database?

The browser reads form input values into a JavaScript object, serializes it with `JSON.stringify`, and sends it using `fetch` with the `Content-Type: application/json` header. Express's `express.json()` parses the request into `req.body`. The route validates and normalizes fields, hashes a password where needed, and calls a prepared/parameterized MySQL query. The server returns JSON; the browser parses the response and refreshes the user list without navigating away.

## 3. Why validate on the server if the HTML form already validates?

HTML attributes such as `required`, `type="email"`, `minlength`, and `maxlength` improve feedback for a normal browser user. A caller can bypass the page and call the API directly, so the server validates every request independently. MySQL constraints provide an additional integrity boundary, for example the unique email key. Client validation is for usability; server validation is mandatory for correctness and security.

## 4. Why use parameterized SQL instead of building a query string?

Parameterized statements keep SQL structure separate from user-provided values. `mysql2` binds values into `?` placeholders; input is not treated as SQL syntax. This prevents SQL injection through these values and makes query intent clearer. Dynamic update column names in this app come only from a fixed server-side allowlist, while user values remain bound parameters.

## 5. How are passwords protected?

Passwords are never stored as plain text. The Node server generates a fresh random salt for each hash and derives a key using Node's built-in `crypto.scrypt`. The database stores a tagged salt-and-derived-key string. Listing queries do not select the hash, and public user objects do not include it. Production login functionality would need to verify a submitted password with a timing-safe comparison against the saved hash.

## 6. What is the difference between `POST`, `GET`, `PUT`, and `DELETE` here?

- `POST` submits a new account and creates a database row.
- `GET` reads users and should not change stored data.
- `PUT` replaces the editable fields for a specific existing user; password is optional so it can remain unchanged.
- `DELETE` removes the row identified by the route's `:id`.

The route ID is parsed as a positive safe integer before it is included in a query.

## 7. How does the app handle duplicate email addresses and missing users?

The database has a unique key on `email_id`, which also handles concurrent insert/update attempts. The API catches MySQL's duplicate-entry error and returns `409 Conflict` with a readable message. Invalid IDs return `400`; a delete or update of a nonexistent user returns `404`. The frontend checks `response.ok` and presents the JSON error message instead of reporting success.

## 8. Why is asynchronous code used for HTTP and MySQL calls?

Network and database operations take time. `fetch`, the `mysql2/promise` pool, and `async`/`await` let Node process other work instead of blocking the event loop while waiting for I/O. Each route awaits the query before it forms the response; rejected promises flow into Express error handling.

## 9. What is CORS, and why is it configured?

Browsers restrict JavaScript requests between different origins. CORS is a browser-enforced permission mechanism that sends response headers telling the browser which origin may read a response. The app serves its page and APIs from the same origin by default, so separate cross-origin access is not needed for its normal workflow. The `cors` middleware supports a configured alternate frontend origin. CORS is not authentication: non-browser clients can still call the API.

## 10. What is the purpose of `express.json()`?

`express.json({ limit: "16kb" })` is Express middleware that parses JSON request bodies and makes the parsed object available at `req.body`. The size limit helps reject unexpectedly large request bodies. Invalid JSON gets a structured `400`; oversized JSON gets `413`. Without this middleware, the route handlers would not receive the parsed JSON fields.

## 11. What happens when an update sends no password?

The frontend omits the password property when the edit field is empty. The backend builds an update statement containing first name, last name, and email only. If a valid replacement password is present, the backend hashes it and adds `password_hash = ?` to the update. The original password hash is not read back to the client or accidentally overwritten with an empty value.

## 12. What are the most important production improvements?

Add authentication and per-user authorization before exposing this API; at present, anyone who reaches it can manage every record. Also add HTTPS, CSRF defenses appropriate for the authentication model, rate limiting, audit logging, a dedicated least-privilege database account, secrets management, database backups, and pagination. Restrict CORS to known frontend origins. Review password policy and use a mature password-verification library/format if the login scope expands.

## Related project guides

- [Main implementation and run guide](./README.md)
- [MySQL schema and query guide](./DATABASE_GUIDE.md)

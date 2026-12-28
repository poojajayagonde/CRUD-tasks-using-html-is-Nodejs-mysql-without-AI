# People Desk: Full-Stack CRUD Application

People Desk is a single-page user directory built with HTML, CSS, browser JavaScript, Node.js, Express, the `cors` middleware, and MySQL through `mysql2`. Register, read, update, and delete accounts from `index.html`; each change uses a JSON API and updates the directory without a page redirect.

## Requirements

- Node.js 18 or newer, with npm.
- MySQL 5.7+ or a compatible MariaDB server.
- A terminal in this project folder.

## Setup and start

### 1. Install the project packages

Run this in the project directory:

```powershell
npm install
```

### 2. Start MySQL and create the schema

Start MySQL using your local MySQL installation or XAMPP control panel. Import [`schema.sql`](./schema.sql) from Command Prompt:

```cmd
mysql -u root -p < schema.sql
```

Enter the MySQL password when prompted. If the local `root` account has no password:

```cmd
mysql -u root < schema.sql
```

With XAMPP, run `mysql.exe` from its `mysql\bin` directory or add that directory to `PATH`. The script creates the `crud_tasks_db` database and a `users` table if they do not already exist. It does not erase existing records. See [DATABASE_GUIDE.md](./DATABASE_GUIDE.md) for all columns and SQL behavior.

### 3. Set database and optional CORS configuration

In PowerShell, set the connection values in the same terminal that will start Node:

```powershell
$env:DB_HOST = "localhost"
$env:DB_PORT = "3306"
$env:DB_USER = "root"
$env:DB_PASSWORD = "your-mysql-password"
$env:DB_NAME = "crud_tasks_db"
```

For an empty local MySQL password, set `$env:DB_PASSWORD = ""`. The defaults are `localhost`, port `3306`, user `root`, an empty password, and database `crud_tasks_db`. For a deployed application, use a dedicated least-privilege database account rather than `root`.

The page and API are served by the same Express server, so the browser uses the same origin and the default CORS origin is `http://localhost:<PORT>`. If you separately host the frontend, configure its exact origin, for example:

```powershell
$env:CORS_ORIGIN = "http://localhost:5500"
```

Do not use a wildcard origin when serving account data.

### 4. Start Node.js and open the application

Run either command from the project folder:

```powershell
node server.js
```

```powershell
npm start
```

Open **http://localhost:3000/** in a browser. `PORT` can change the HTTP port; for example, `$env:PORT = "4000"` makes the site available at `http://localhost:4000/`. Node runs the Express server in the terminal process. Keep that process running while using the app; press **Ctrl+C** in that terminal to stop it.

The browser and server communicate using HTTP requests to the local Node server. This example uses plain HTTP for local development; it does not set up HTTPS or TLS. In production, terminate HTTPS using a properly configured reverse proxy or hosting platform. If the server exits on startup, verify MySQL is running, the schema was imported, and `DB_*` settings match the MySQL account.

## How information moves through the application

### 1. Capture input in the frontend

[`index.html`](./index.html) contains one form with `firstName`, `lastName`, `emailId`, and `password` inputs. Labels connect to their input IDs, and browser attributes (`required`, `type="email"`, `minlength`, `maxlength`) provide immediate standard form checks. No full-page form submission occurs.

When the form is submitted, [`script.js`](./script.js) handles the `submit` event, prevents its default navigation, reads the fields, and builds a JavaScript object. It sends a JSON representation of that object using `fetch`. The password exists only in the submitted request and is cleared from the form after success; it is not kept in browser storage or returned by the read API.

### 2. Validate at both ends

Browser HTML validation improves usability, but browser validation can be bypassed. The server independently checks that the request is a JSON object; trims names; limits each name to 50 characters; lowercases and validates email (maximum 254 characters); and enforces a non-blank password of 8–128 characters for registration. Updates may omit the password to leave its existing hash unchanged. A supplied replacement password is validated and hashed.

The API rejects invalid data before running a database write. The database also enforces a unique email constraint to prevent duplicate accounts, including when concurrent requests race. The frontend displays validation, network, and API error messages in the page; it does not silently treat an error response as a success.

### 3. Send a request and handle its response

[`script.js`](./script.js) calls `requestJson()` for same-origin endpoints such as `/api/register`, `/api/users`, and `/api/users/:id`. It sends JSON headers for requests with bodies, awaits the response, parses JSON, checks `response.ok`, and surfaces the server's `message` when the response is an error. On success it refreshes the directory from `GET /api/users` and updates the DOM without redirecting.

### 4. Process the API and persist in MySQL

[`server.js`](./server.js) creates an Express app, enables CORS, and uses `express.json()` to parse bounded JSON request bodies into `req.body`. Express matches the HTTP method and URL to an API route. The route validates the input, transforms a plain-text password into a salted `scrypt` hash, then calls `mysql2/promise` using parameterized SQL. The MySQL pool executes the query and returns rows or a result object. The server maps database columns to safe public JSON properties and selects an HTTP status code.

The response goes back to `fetch`; the browser checks it and re-renders the directory. Raw passwords and database password hashes are never included in the directory API response.

## Four important implementation snippets

These are short examples of the data path. The full form, validators, responses, and error handling are in the linked source files.

### 1. Capture form data and prevent page navigation (`script.js`)

```js
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const payload = {
    firstName: firstNameInput.value,
    lastName: lastNameInput.value,
    emailId: emailInput.value,
    password: passwordInput.value,
  };
});
```

In edit mode the frontend only adds `password` to the update payload if the user enters a replacement. The HTML form is not navigated to a separate result page.

### 2. Send JSON and surface API errors (`script.js`)

```js
const response = await fetch("/api/register", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});
const result = await response.json();
if (!response.ok) throw new Error(result.message);
showMessage(result.message, "success");
```

The real `requestJson()` helper also reports network failures and malformed responses. It is shared by create, read, update, and delete interactions.

### 3. Validate request data on the server (`server.js`)

```js
const firstName = typeof body.firstName === "string" ? body.firstName.trim() : "";
const emailId = typeof body.emailId === "string"
  ? body.emailId.trim().toLowerCase()
  : "";

if (!firstName || firstName.length > 50) {
  errors.firstName = "First name is required and must be 50 characters or fewer.";
}
```

The actual validator checks all fields and returns an errors object. This is separate from frontend validation because the API cannot trust client input.

### 4. Persist with parameterized SQL (`server.js`)

```js
const [result] = await database.execute(
  "INSERT INTO users (first_name, last_name, email_id, password_hash) VALUES (?, ?, ?, ?)",
  [value.firstName, value.lastName, value.emailId, passwordHash],
);
```

The `?` markers are bound to values by `mysql2`; user input is not concatenated into SQL. The full implementation handles uniqueness conflicts and returns a `201 Created` response.

## CRUD API and control flow

All API request and response bodies use JSON.

| HTTP method | Endpoint | Purpose | Successful response |
| --- | --- | --- | --- |
| `POST` | `/api/register` | Validate input, hash password, create an account | `201 Created` |
| `GET` | `/api/users` | Read all accounts without password hashes | `200 OK` |
| `PUT` | `/api/users/:id` | Update name/email and optionally password | `200 OK` |
| `DELETE` | `/api/users/:id` | Delete an account by numeric ID | `200 OK` |
| `GET` | `/api/health` | Check the MySQL connection | `200 OK` |

Important conditions and loops:

- Frontend `if/else` branches select **create** or **update** mode, decide whether to send a replacement password, confirm a deletion, and render either users or an empty/error state.
- The frontend `for...of` loop creates one table row per user. It uses DOM nodes and `textContent` for displayed database values rather than inserting those values as HTML.
- The backend validator uses `if/else` checks to collect field errors and returns them before SQL executes.
- The backend uses `if` branches to validate IDs, check for duplicate email errors, decide whether an update includes a password, and distinguish a missing row from a no-op update.
- `rows.map(toPublicUser)` transforms each MySQL row into the public JSON shape. The SQL result list is what gets iterated over by the browser.
- An error-handling middleware formats invalid JSON and oversized body responses. Unexpected errors are logged on the server and return a generic `500` message rather than SQL internals.

The complete database query and schema walkthrough is in [DATABASE_GUIDE.md](./DATABASE_GUIDE.md).

## Why `package.json` matters

[`package.json`](./package.json) is the Node/npm project manifest. It records the application name and version, CommonJS module mode, minimum Node.js version, and runtime dependencies (`express`, `cors`, and `mysql2`). Its scripts provide the standard startup and test commands:

```json
{
  "main": "server.js",
  "scripts": {
    "start": "node server.js",
    "test": "node --test"
  },
  "dependencies": {
    "cors": "^2.8.6",
    "express": "^5.3.0",
    "mysql2": "^3.27.0"
  }
}
```

`npm install` reads the manifest and installs required packages. [`package-lock.json`](./package-lock.json) records the resolved dependency tree so installs can be reproduced. Avoid editing the lock file by hand; update dependencies through npm and review the resulting changes. `npm start` and `npm test` run the scripts declared in `package.json`.

## Project files

```text
index.html          Single-page form and user directory
styles.css          Responsive styling
script.js           Browser input, fetch requests, and DOM rendering
server.js           Node.js/Express HTTP server, validation, API, MySQL pool
schema.sql          Database and users table definition
DATABASE_GUIDE.md   Table, constraints, and SQL walkthrough
INTERVIEW_QA.md     Full-stack CRUD interview questions and answers
test/server.test.js API tests using an in-memory database adapter
```

## Run automated tests

```powershell
npm test
```

Tests cover registration, reading, updating (including password changes), deletion, duplicate-email handling, request validation, malformed JSON, and the configured CORS preflight. The automated API tests use an in-memory database adapter and do not require a live MySQL server. The HTTP-to-MySQL flow was also verified locally.

## Important security limitations

This is a local learning/demo CRUD app, not an authenticated user-management system. It intentionally has no login, user authorization, CSRF protection, rate limiting, or pagination. Anyone who can reach the server can list, change, or delete directory records. Do not expose it to a network or use it for real accounts until authentication, access control, HTTPS, appropriate CORS rules, and operational security are in place.

"use strict";

const assert = require("node:assert/strict");
const { once } = require("node:events");
const { test } = require("node:test");
const { createApp } = require("../server");

function createMemoryDatabase() {
  const users = [];
  let nextId = 1;

  return {
    users,
    async query(sql) {
      if (sql === "SELECT 1") {
        return [[{ 1: 1 }], []];
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
    async execute(sql, values = []) {
      if (sql.startsWith("INSERT INTO users")) {
        const [firstName, lastName, emailId, passwordHash] = values;
        if (users.some((user) => user.email_id === emailId)) {
          throw Object.assign(new Error("Duplicate email"), { code: "ER_DUP_ENTRY" });
        }
        const id = nextId++;
        users.push({
          id,
          first_name: firstName,
          last_name: lastName,
          email_id: emailId,
          password_hash: passwordHash,
          created_at: "2025-01-01T00:00:00.000Z",
        });
        return [{ insertId: id, affectedRows: 1 }, []];
      }

      if (sql.startsWith("SELECT id, first_name")) {
        return [
          users.map(({ id, first_name, last_name, email_id, created_at }) => ({
            id,
            first_name,
            last_name,
            email_id,
            created_at,
          })),
          [],
        ];
      }

      if (sql.startsWith("SELECT id FROM users WHERE id = ?")) {
        return [users.filter((user) => user.id === values[0]).map(({ id }) => ({ id })), []];
      }

      if (sql.startsWith("UPDATE users SET")) {
        const hasPassword = sql.includes("password_hash = ?");
        const id = values[values.length - 1];
        const user = users.find((entry) => entry.id === id);
        if (!user) {
          return [{ affectedRows: 0 }, []];
        }

        const [firstName, lastName, emailId] = values;
        if (users.some((entry) => entry.id !== id && entry.email_id === emailId)) {
          throw Object.assign(new Error("Duplicate email"), { code: "ER_DUP_ENTRY" });
        }

        const changed = user.first_name !== firstName
          || user.last_name !== lastName
          || user.email_id !== emailId
          || (hasPassword && user.password_hash !== values[3]);
        user.first_name = firstName;
        user.last_name = lastName;
        user.email_id = emailId;
        if (hasPassword) {
          user.password_hash = values[3];
        }
        return [{ affectedRows: changed ? 1 : 0 }, []];
      }

      if (sql.startsWith("DELETE FROM users")) {
        const index = users.findIndex((user) => user.id === values[0]);
        if (index === -1) {
          return [{ affectedRows: 0 }, []];
        }
        users.splice(index, 1);
        return [{ affectedRows: 1 }, []];
      }

      throw new Error(`Unexpected statement: ${sql}`);
    },
  };
}

test("registration and user CRUD APIs validate and handle responses", async (t) => {
  const database = createMemoryDatabase();
  const server = createApp(database).listen(0);
  await once(server, "listening");
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));

  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const send = async (url, options) => {
    const response = await fetch(`${baseUrl}${url}`, options);
    return { response, body: await response.json() };
  };
  const account = {
    firstName: "  Maya ",
    lastName: "Patel ",
    emailId: "MAYA@example.com ",
    password: "passphrase-123",
  };

  const invalid = await send("/api/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...account, password: "short" }),
  });
  assert.equal(invalid.response.status, 400);
  assert.ok(invalid.body.errors.password);

  const created = await send("/api/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(account),
  });
  assert.equal(created.response.status, 201);
  assert.equal(created.body.user.firstName, "Maya");
  assert.equal(created.body.user.emailId, "maya@example.com");
  assert.equal(Object.hasOwn(created.body.user, "password"), false);
  assert.match(database.users[0].password_hash, /^scrypt\$[a-f0-9]+\$[a-f0-9]+$/);

  const duplicate = await send("/api/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(account),
  });
  assert.equal(duplicate.response.status, 409);

  const listed = await send("/api/users");
  assert.equal(listed.response.status, 200);
  assert.equal(listed.body.users.length, 1);
  assert.equal(Object.hasOwn(listed.body.users[0], "password_hash"), false);

  const updated = await send("/api/users/1", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      firstName: "Maya",
      lastName: "Shah",
      emailId: "maya@example.com",
    }),
  });
  assert.equal(updated.response.status, 200);
  assert.equal(updated.body.user.lastName, "Shah");

  const originalPasswordHash = database.users[0].password_hash;
  const passwordUpdated = await send("/api/users/1", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      firstName: "Maya",
      lastName: "Shah",
      emailId: "maya@example.com",
      password: "updated-pass-456",
    }),
  });
  assert.equal(passwordUpdated.response.status, 200);
  assert.notEqual(database.users[0].password_hash, originalPasswordHash);
  const updatedPasswordHash = database.users[0].password_hash;

  const unchanged = await send("/api/users/1", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      firstName: "Maya",
      lastName: "Shah",
      emailId: "maya@example.com",
    }),
  });
  assert.equal(unchanged.response.status, 200);
  assert.equal(database.users[0].password_hash, updatedPasswordHash);

  const removed = await send("/api/users/1", { method: "DELETE" });
  assert.equal(removed.response.status, 200);
  assert.equal((await send("/api/users")).body.users.length, 0);

  const missing = await send("/api/users/1", { method: "DELETE" });
  assert.equal(missing.response.status, 404);
});

test("malformed JSON receives a structured client error", async (t) => {
  const server = createApp(createMemoryDatabase()).listen(0);
  await once(server, "listening");
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{",
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).message, /valid JSON/i);
});

test("CORS allows the configured frontend origin", async (t) => {
  const allowedOrigin = "http://localhost:5500";
  const server = createApp(createMemoryDatabase(), allowedOrigin).listen(0);
  await once(server, "listening");
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/users`, {
    method: "OPTIONS",
    headers: {
      Origin: allowedOrigin,
      "Access-Control-Request-Method": "GET",
    },
  });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), allowedOrigin);
});

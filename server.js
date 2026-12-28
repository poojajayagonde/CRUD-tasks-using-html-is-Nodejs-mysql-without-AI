const crypto = require("node:crypto");
const path = require("node:path");
const { promisify } = require("node:util");
const cors = require("cors");
const express = require("express");
const mysql = require("mysql2/promise");

const scrypt = promisify(crypto.scrypt);
const PORT = Number(process.env.PORT || 3000);
const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "crud_tasks_db",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

function validateUserInput(body, { requirePassword = true } = {}) {
  const errors = {};
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { errors: { body: "A JSON object is required." } };
  }

  const firstName = typeof body.firstName === "string" ? body.firstName.trim() : "";
  const lastName = typeof body.lastName === "string" ? body.lastName.trim() : "";
  const emailId = typeof body.emailId === "string" ? body.emailId.trim().toLowerCase() : "";

  if (!firstName) {
    errors.firstName = "First name is required.";
  } else if (firstName.length > 50) {
    errors.firstName = "First name must be 50 characters or fewer.";
  }

  if (!lastName) {
    errors.lastName = "Last name is required.";
  } else if (lastName.length > 50) {
    errors.lastName = "Last name must be 50 characters or fewer.";
  }

  if (!emailId) {
    errors.emailId = "Email address is required.";
  } else if (emailId.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailId)) {
    errors.emailId = "Enter a valid email address.";
  }

  const hasPassword = Object.prototype.hasOwnProperty.call(body, "password");
  let password;
  if (requirePassword || hasPassword) {
    if (typeof body.password !== "string") {
      errors.password = "Password must be text.";
    } else if (!requirePassword && body.password === "") {
      password = undefined;
    } else if (body.password.trim().length === 0 || body.password.length < 8 || body.password.length > 128) {
      errors.password = "Password must be 8–128 characters and cannot be blank.";
    } else {
      password = body.password;
    }
  }

  return {
    value: { firstName, lastName, emailId, password },
    errors,
  };
}

function parseUserId(value) {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
    return null;
  }

  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = await scrypt(password, salt, 64);
  return `scrypt$${salt}$${derivedKey.toString("hex")}`;
}

function toPublicUser(row) {
  return {
    id: Number(row.id),
    firstName: row.first_name,
    lastName: row.last_name,
    emailId: row.email_id,
    createdAt: row.created_at,
  };
}

function createApp(database = pool, corsOrigin = process.env.CORS_ORIGIN || `http://localhost:${PORT}`) {
  const app = express();
  app.disable("x-powered-by");
  app.use(cors({ origin: corsOrigin }));
  app.use(express.json({ limit: "16kb" }));

  const sendFile = (fileName) => (req, res, next) => {
    res.sendFile(path.join(__dirname, fileName), (error) => {
      if (error) {
        next(error);
      }
    });
  };

  app.get("/", sendFile("index.html"));
  app.get("/index.html", sendFile("index.html"));
  app.get("/styles.css", sendFile("styles.css"));
  app.get("/script.js", sendFile("script.js"));

  app.get("/api/health", async (req, res) => {
    await database.query("SELECT 1");
    res.json({ status: "ok" });
  });

  app.post("/api/register", async (req, res) => {
    const { value, errors } = validateUserInput(req.body);
    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ message: "Please correct the highlighted account details.", errors });
    }

    const passwordHash = await hashPassword(value.password);
    try {
      const [result] = await database.execute(
        "INSERT INTO users (first_name, last_name, email_id, password_hash) VALUES (?, ?, ?, ?)",
        [value.firstName, value.lastName, value.emailId, passwordHash],
      );

      return res.status(201).json({
        message: "Account created successfully.",
        user: {
          id: Number(result.insertId),
          firstName: value.firstName,
          lastName: value.lastName,
          emailId: value.emailId,
        },
      });
    } catch (error) {
      if (error.code === "ER_DUP_ENTRY") {
        return res.status(409).json({ message: "An account with that email address already exists." });
      }
      throw error;
    }
  });

  app.get("/api/users", async (req, res) => {
    const [rows] = await database.execute(
      "SELECT id, first_name, last_name, email_id, created_at FROM users ORDER BY created_at DESC, id DESC",
    );
    res.json({ users: rows.map(toPublicUser) });
  });

  app.put("/api/users/:id", async (req, res) => {
    const id = parseUserId(req.params.id);
    if (id === null) {
      return res.status(400).json({ message: "User ID must be a positive whole number." });
    }

    const { value, errors } = validateUserInput(req.body, { requirePassword: false });
    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ message: "Please correct the account details.", errors });
    }

    const fields = ["first_name = ?", "last_name = ?", "email_id = ?"];
    const values = [value.firstName, value.lastName, value.emailId];
    if (value.password !== undefined) {
      fields.push("password_hash = ?");
      values.push(await hashPassword(value.password));
    }
    values.push(id);

    try {
      const [result] = await database.execute(
        `UPDATE users SET ${fields.join(", ")} WHERE id = ?`,
        values,
      );

      if (result.affectedRows === 0) {
        const [existing] = await database.execute("SELECT id FROM users WHERE id = ?", [id]);
        if (existing.length === 0) {
          return res.status(404).json({ message: "That account could not be found." });
        }
      }

      return res.json({
        message: "Account updated successfully.",
        user: { id, firstName: value.firstName, lastName: value.lastName, emailId: value.emailId },
      });
    } catch (error) {
      if (error.code === "ER_DUP_ENTRY") {
        return res.status(409).json({ message: "An account with that email address already exists." });
      }
      throw error;
    }
  });

  app.delete("/api/users/:id", async (req, res) => {
    const id = parseUserId(req.params.id);
    if (id === null) {
      return res.status(400).json({ message: "User ID must be a positive whole number." });
    }

    const [result] = await database.execute("DELETE FROM users WHERE id = ?", [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "That account could not be found." });
    }

    return res.json({ message: "Account deleted successfully." });
  });

  app.use((req, res) => {
    if (req.path.startsWith("/api/")) {
      return res.status(404).json({ message: "API endpoint not found." });
    }
    return res.status(404).send("Page not found.");
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) {
      return next(error);
    }

    if (error.type === "entity.parse.failed") {
      return res.status(400).json({ message: "Request body must contain valid JSON." });
    }
    if (error.type === "entity.too.large") {
      return res.status(413).json({ message: "Request body is too large." });
    }

    console.error("Request failed:", error);
    return res.status(500).json({ message: "The server could not complete the request. Please try again." });
  });

  return app;
}

if (require.main === module) {
  const app = createApp();
  pool.getConnection()
    .then((connection) => {
      connection.release();
      const server = app.listen(PORT, () => {
        console.log(`People Desk is ready at http://localhost:${PORT}`);
      });
      server.on("error", async (error) => {
        console.error(`Unable to start the HTTP server: ${error.message}`);
        await pool.end();
        process.exitCode = 1;
      });
    })
    .catch(async (error) => {
      console.error(`Unable to connect to MySQL. Check your DB_* settings and schema.sql. ${error.message}`);
      await pool.end();
      process.exitCode = 1;
    });
}

module.exports = { createApp, hashPassword, parseUserId, pool, validateUserInput };



# Database Guide

This document covers the MySQL schema, how the Node app connects, every database statement used by the API, and how account values are stored and returned.

## Database used by the project

[`schema.sql`](./schema.sql) creates the database if needed and selects it for the subsequent table definition:

```sql
CREATE DATABASE IF NOT EXISTS crud_tasks_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE crud_tasks_db;
```

- `IF NOT EXISTS` makes initial setup repeatable without dropping or replacing an existing database.
- `utf8mb4` supports the full Unicode character set, including emoji and supplementary characters.
- `utf8mb4_unicode_ci` is a case-insensitive Unicode collation. The API additionally normalizes email addresses to lowercase before saving.

## `users` table schema

```sql
CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  first_name VARCHAR(50) NOT NULL,
  last_name VARCHAR(50) NOT NULL,
  email_id VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email_id (email_id)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
```

| Column | Type | Purpose |
| --- | --- | --- |
| `id` | `INT UNSIGNED` | Auto-incrementing primary key used by API routes |
| `first_name` | `VARCHAR(50)` | Required first name |
| `last_name` | `VARCHAR(50)` | Required last name |
| `email_id` | `VARCHAR(254)` | Required, unique, normalized contact identifier |
| `password_hash` | `VARCHAR(255)` | Salted Node `scrypt` value; never returned by the read endpoint |
| `created_at` | `TIMESTAMP` | Set automatically at insertion |
| `updated_at` | `TIMESTAMP` | Set automatically at insertion and changed on row updates |

`PRIMARY KEY (id)` identifies one row efficiently. `UNIQUE KEY uq_users_email_id (email_id)` enforces uniqueness at the database even if concurrent API requests use the same address. `NOT NULL` and field lengths are a final constraint in addition to API validation. InnoDB provides transactional, crash-recoverable storage and supports relational features if the schema later needs them.

The API response uses camelCase names (`firstName`, `emailId`), while stored MySQL column names use snake_case. `toPublicUser()` in [`server.js`](./server.js) performs that mapping and intentionally excludes `password_hash`.

## Where connection settings live

The Node server creates a `mysql2/promise` connection pool in `server.js`. Configuration is read from environment variables, with these local development defaults:

| Variable | Default | Meaning |
| --- | --- | --- |
| `DB_HOST` | `localhost` | MySQL host |
| `DB_PORT` | `3306` | MySQL TCP port |
| `DB_USER` | `root` | MySQL account |
| `DB_PASSWORD` | empty string | MySQL account password |
| `DB_NAME` | `crud_tasks_db` | Database to select |

The pool waits for available connections, keeps up to ten active connections, and is shared by asynchronous API requests. A pool is preferable to opening a fresh database connection for every HTTP request. At process startup, the app requests a connection so an unavailable/misconfigured MySQL server is reported immediately.

Use environment variables for local configuration rather than committing a real database password into source control. For deployed applications, use a dedicated MySQL account with only the permissions needed for this database; do not use a superuser.

## SQL used by the application

All statements below are executed through `mysql2/promise`. Data values use `?` placeholders and a separate values array. Do not replace these with string concatenation.

### 1. Check connectivity

The health endpoint executes:

```sql
SELECT 1;
```

It verifies that the configured connection can run a query. It does not read or change user data.

### 2. Create/register a user

After server-side validation and password hashing, registration executes:

```sql
INSERT INTO users (first_name, last_name, email_id, password_hash)
VALUES (?, ?, ?, ?);
```

The corresponding values are `[firstName, lastName, normalizedEmail, passwordHash]`. MySQL supplies `id`, `created_at`, and `updated_at`. The API returns the new ID and public fields, not the hash. A duplicate `email_id` violates the unique index and is returned to the frontend as `409 Conflict`.

### 3. Read the directory

The list endpoint executes:

```sql
SELECT id, first_name, last_name, email_id, created_at
FROM users
ORDER BY created_at DESC, id DESC;
```

The explicit column list is intentional: password hashes are not needed to render the directory. The result is mapped to safe JSON objects before Express serializes it.

### 4. Update a user

An update without a password executes this parameterized statement:

```sql
UPDATE users
SET first_name = ?, last_name = ?, email_id = ?
WHERE id = ?;
```

If a new password is provided, validated, and hashed, the server adds a fixed server-authored column assignment:

```sql
UPDATE users
SET first_name = ?, last_name = ?, email_id = ?, password_hash = ?
WHERE id = ?;
```

Only a server-controlled list of column names is composed into the SQL; each user-provided value stays a bound parameter. If MySQL reports no affected rows, the app checks `SELECT id FROM users WHERE id = ?` to distinguish a nonexistent ID (`404 Not Found`) from an existing row whose submitted values were unchanged (successful no-op update). Duplicate-email updates return `409 Conflict`.

### 5. Delete a user

The delete endpoint executes:

```sql
DELETE FROM users
WHERE id = ?;
```

The user ID is parsed as a positive safe integer and bound as a value. If `affectedRows` is zero, the API returns `404 Not Found`; otherwise it returns a success message. The deleted row cannot be recovered through this API.

## Database and API input validation

The server validates first and last names, email, password, and the route ID before using them in SQL. Email is trimmed and lowercased before it is written. Passwords are never stored in their original form: Node creates a random salt and uses `crypto.scrypt` to derive a hash, then the combined algorithm marker, salt, and key are saved in `password_hash`.

`mysql2.execute(sql, values)` binds values as query parameters. Validation limits inappropriate inputs, and parameterization keeps those inputs separate from the SQL syntax. They solve different problems and both are necessary. Unique and not-null constraints protect the data even if a future API path misses an application check.

The current example does not include database migrations or starter/demo user records. Schema changes should be applied as reviewed migrations or carefully edited, repeatable SQL; do not drop a production table to apply a schema change.

## Create, inspect, and back up the database

Create the schema from Command Prompt:

```cmd
mysql -u root -p < schema.sql
```

Inspect the schema and records:

```sql
USE crud_tasks_db;
SHOW CREATE TABLE users;
SELECT id, first_name, last_name, email_id, created_at, updated_at
FROM users
ORDER BY id;
```

The select deliberately omits `password_hash`. Never publish database dumps or query output containing credentials or personal data.

Back up this demo database to a file from Command Prompt:

```cmd
mysqldump -u root -p crud_tasks_db > crud_tasks_db_backup.sql
```

Restore into a database by importing the dump:

```cmd
mysql -u root -p crud_tasks_db < crud_tasks_db_backup.sql
```

Use the correct least-privilege account and secure backup storage for real deployments. A dump contains personal data and password hashes and should be protected accordingly.

## Related project guides

- [Full-stack setup and request-flow guide](./README.md)
- [CRUD interview questions and answers](./INTERVIEW_QA.md)

"use strict";

const form = document.getElementById("user-form");
const firstNameInput = document.getElementById("firstName");
const lastNameInput = document.getElementById("lastName");
const emailInput = document.getElementById("emailId");
const passwordInput = document.getElementById("password");
const passwordLabel = document.getElementById("password-label");
const passwordHint = document.getElementById("password-hint");
const submitButton = document.getElementById("submit-button");
const submitLabel = document.getElementById("submit-label");
const cancelButton = document.getElementById("cancel-edit");
const formTitle = document.getElementById("form-title");
const statusMessage = document.getElementById("status-message");
const userList = document.getElementById("user-list");
const userCount = document.getElementById("user-count");

let editingUserId = null;

function showMessage(message, type) {
  statusMessage.textContent = message;
  statusMessage.dataset.type = type;
  statusMessage.hidden = !message;
}

async function requestJson(url, options = {}) {
  let response;

  try {
    response = await fetch(url, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
    });
  } catch {
    throw new Error("Could not reach the server. Check that node server.js is running.");
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error(`The server returned an unreadable response (${response.status}).`);
  }

  if (!response.ok) {
    throw new Error(result.message || `The request failed (${response.status}).`);
  }

  return result;
}

function makeCell(text, className = "") {
  const cell = document.createElement("td");
  if (className) {
    cell.className = className;
  }
  cell.textContent = text;
  return cell;
}

function formatCreatedDate(value) {
  if (!value) {
    return "—";
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

function renderUsers(users) {
  userList.replaceChildren();
  userCount.textContent = `${users.length} ${users.length === 1 ? "person" : "people"}`;

  if (users.length === 0) {
    const row = document.createElement("tr");
    const cell = makeCell("No accounts yet. Add the first person using the form.", "empty-cell");
    cell.colSpan = 4;
    row.append(cell);
    userList.append(row);
    return;
  }

  for (const user of users) {
    const row = document.createElement("tr");
    const nameCell = document.createElement("td");
    const person = document.createElement("div");
    const avatar = document.createElement("span");
    const fullName = `${user.firstName} ${user.lastName}`;

    person.className = "person-cell";
    avatar.className = "avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase();
    person.append(avatar, document.createTextNode(fullName));
    nameCell.append(person);

    row.append(
      nameCell,
      makeCell(user.emailId),
      makeCell(formatCreatedDate(user.createdAt)),
    );

    const actionsCell = document.createElement("td");
    const actions = document.createElement("div");
    const editButton = document.createElement("button");
    const deleteButton = document.createElement("button");

    actions.className = "row-actions";
    editButton.type = "button";
    editButton.className = "icon-button";
    editButton.dataset.action = "edit";
    editButton.dataset.userId = user.id;
    editButton.textContent = "Edit";
    editButton.setAttribute("aria-label", `Edit ${fullName}`);

    deleteButton.type = "button";
    deleteButton.className = "icon-button delete";
    deleteButton.dataset.action = "delete";
    deleteButton.dataset.userId = user.id;
    deleteButton.dataset.fullName = fullName;
    deleteButton.textContent = "Delete";
    deleteButton.setAttribute("aria-label", `Delete ${fullName}`);

    actions.append(editButton, deleteButton);
    actionsCell.append(actions);
    row.append(actionsCell);
    userList.append(row);
  }
}

async function loadUsers(showErrors = true) {
  try {
    const result = await requestJson("/api/users");
    renderUsers(result.users);
    return true;
  } catch (error) {
    if (showErrors) {
      showMessage(error.message, "error");
    }

    userList.replaceChildren();
    const row = document.createElement("tr");
    const cell = makeCell("The directory could not be loaded. Please try again.", "empty-cell");
    cell.colSpan = 4;
    row.append(cell);
    userList.append(row);
    userCount.textContent = "Unavailable";
    return false;
  }
}

function setCreateMode() {
  editingUserId = null;
  form.reset();
  formTitle.textContent = "Create an account";
  submitLabel.textContent = "Create account";
  passwordLabel.textContent = "Password";
  passwordInput.required = true;
  passwordInput.placeholder = "At least 8 characters";
  passwordHint.textContent = "Use 8–128 characters. Passwords are stored as secure hashes.";
  cancelButton.hidden = true;
}

function setEditMode(user) {
  editingUserId = user.id;
  firstNameInput.value = user.firstName;
  lastNameInput.value = user.lastName;
  emailInput.value = user.emailId;
  passwordInput.value = "";
  passwordInput.required = false;
  passwordInput.placeholder = "Leave blank to keep the current password";
  passwordLabel.textContent = "New password (optional)";
  passwordHint.textContent = "Leave blank to keep the current password; a new password must be 8–128 characters.";
  formTitle.textContent = "Update account";
  submitLabel.textContent = "Save changes";
  cancelButton.hidden = false;
  firstNameInput.focus();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  showMessage("", "");
  submitButton.disabled = true;

  const payload = {
    firstName: firstNameInput.value,
    lastName: lastNameInput.value,
    emailId: emailInput.value,
  };

  if (editingUserId === null || passwordInput.value !== "") {
    payload.password = passwordInput.value;
  }

  const isEditing = editingUserId !== null;
  const url = isEditing ? `/api/users/${editingUserId}` : "/api/register";
  const method = isEditing ? "PUT" : "POST";

  try {
    const result = await requestJson(url, {
      method,
      body: JSON.stringify(payload),
    });
    setCreateMode();

    if (await loadUsers(false)) {
      showMessage(result.message, "success");
    } else {
      showMessage(`${result.message} The change was saved, but the directory could not be refreshed.`, "error");
    }
  } catch (error) {
    showMessage(error.message, "error");
  } finally {
    submitButton.disabled = false;
  }
});

cancelButton.addEventListener("click", () => {
  setCreateMode();
  showMessage("", "");
});

userList.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) {
    return;
  }

  const userId = Number(button.dataset.userId);
  const action = button.dataset.action;

  if (action === "edit") {
    try {
      const { users } = await requestJson("/api/users");
      const user = users.find((entry) => Number(entry.id) === userId);
      if (!user) {
        showMessage("That account is no longer in the directory. Refresh and try again.", "error");
        await loadUsers(false);
        return;
      }

      setEditMode(user);
      showMessage("", "");
      form.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (error) {
      showMessage(error.message, "error");
    }
    return;
  }

  if (action === "delete") {
    const name = button.dataset.fullName || "this account";
    if (!window.confirm(`Delete ${name}? This cannot be undone.`)) {
      return;
    }

    button.disabled = true;
    try {
      const result = await requestJson(`/api/users/${userId}`, { method: "DELETE" });
      if (editingUserId === userId) {
        setCreateMode();
      }

      if (await loadUsers(false)) {
        showMessage(result.message, "success");
      } else {
        showMessage(`${result.message} The account was deleted, but the directory could not be refreshed.`, "error");
      }
    } catch (error) {
      button.disabled = false;
      showMessage(error.message, "error");
    }
  }
});

cancelButton.hidden = true;
loadUsers();

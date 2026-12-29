"use strict";

/* BXR ADMIN CONFIG */

const SUPABASE_URL = "https://caintdyewpyvarjtumzf.supabase.co";

// Wstaw aktualny Publishable key z Supabase.
// Nie używaj Secret ani service_role key.
const SUPABASE_KEY = "sb_publishable_bUrir58QOO5DXggt-ZF9PQ_ikEpa943";

const AUTH_DOMAIN = "@accounts.better18.invalid";

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

/* ELEMENTS */

const $ = (selector) => document.querySelector(selector);

const loginScreen = $("#login-screen");
const dashboard = $("#dashboard");
const loginForm = $("#login-form");
const loginError = $("#login-error");
const logoutButton = $("#logout-btn");

let currentUser = null;
let currentProfile = null;
let profilesCache = [];

/* HELPERS */

function showError(message) {
  loginError.textContent = message;
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.remove("hidden");

  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => {
    toast.classList.add("hidden");
  }, 3500);
}

function showLogin() {
  loginScreen.classList.remove("hidden");
  dashboard.classList.add("hidden");
}

function showDashboard() {
  loginScreen.classList.add("hidden");
  dashboard.classList.remove("hidden");
}

function usernameToEmail(username) {
  return username.trim().toLowerCase() + AUTH_DOMAIN;
}

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
}

function setText(selector, value) {
  const element = $(selector);
  if (element) element.textContent = value ?? "";
}

/* AUTHENTICATION */

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  showError("");

  const username = $("#username").value.trim();
  const password = $("#password").value;

  if (!username || !password) {
    showError("Enter your username and password.");
    return;
  }

  const submitButton = loginForm.querySelector("button[type='submit']");
  submitButton.disabled = true;
  submitButton.textContent = "Signing in...";

  try {
    const { data, error } = await db.auth.signInWithPassword({
      email: usernameToEmail(username),
      password
    });

    if (error) throw error;

    await verifyAdminAccess(data.user);
  } catch (error) {
    console.error("Login error:", error);
    showError(error.message || "Unable to sign in.");
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Sign in";
  }
});

/* SERVER-SIDE ADMIN CHECK */

async function verifyAdminAccess(user) {
  if (!user) {
    showLogin();
    return;
  }

  currentUser = user;

  const { data, error } = await db.rpc("admin_has_access");

  if (error) {
    console.error("Admin permission check failed:", error);

    await db.auth.signOut();
    currentUser = null;
    showLogin();

    showError(
      "Admin verification is not configured yet. Ask the database administrator to set up the security functions."
    );

    return;
  }

  if (data !== true) {
    await db.auth.signOut();
    currentUser = null;
    showLogin();
    showError("This account does not have administrator access.");
    return;
  }

  await initializeDashboard();
}

/* DASHBOARD INITIALIZATION */

async function initializeDashboard() {
  showDashboard();

  const { data, error } = await db
    .from("profiles")
    .select("id, nick, created_at")
    .eq("id", currentUser.id)
    .maybeSingle();

  if (error) {
    console.error("Profile error:", error);
  }

  currentProfile = data || null;

  const username =
    currentProfile?.nick ||
    currentUser.email?.split("@")[0] ||
    "Admin";

  setText("#admin-name", username);
  setText("#user-avatar", username.charAt(0).toUpperCase());

  await loadOverview();
  navigateTo("overview");
}

/* NAVIGATION */

function navigateTo(pageName) {
  const allowedPages = ["overview", "users", "roles", "audit"];

  if (!allowedPages.includes(pageName)) return;

  document.querySelectorAll(".page").forEach((page) => {
    page.classList.add("hidden");
  });

  const target = $("#page-" + pageName);

  if (target) target.classList.remove("hidden");

  document.querySelectorAll(".nav-item").forEach((button) => {
    button.classList.toggle(
      "active",
      button.dataset.page === pageName
    );
  });

  const titles = {
    overview: "Overview",
    users: "Users",
    roles: "Roles & Access",
    audit: "Audit Log"
  };

  setText("#page-title", titles[pageName]);
  setText("#breadcrumb-page", titles[pageName]);

  if (pageName === "users") loadUsers();
  if (pageName === "roles") loadRoles();
  if (pageName === "audit") loadAuditLog();
}

document.querySelectorAll(".nav-item").forEach((button) => {
  button.addEventListener("click", () => {
    navigateTo(button.dataset.page);
  });
});

document.querySelectorAll("[data-go]").forEach((button) => {
  button.addEventListener("click", () => {
    navigateTo(button.dataset.go);
  });
});/* OVERVIEW */

async function loadOverview() {
  const { count, error } = await db
    .from("profiles")
    .select("*", { count: "exact", head: true });

  if (error) {
    console.error("User count error:", error);
    setText("#stat-users", "—");
  } else {
    setText("#stat-users", String(count ?? 0));
  }

  const { data, error: rolesError } = await db.rpc("admin_list_roles");

  if (rolesError) {
    console.warn("Admin roles are not configured:", rolesError);
    setText("#stat-admins", "—");
  } else {
    setText("#stat-admins", String(Array.isArray(data) ? data.length : 0));
  }
}

/* USERS */

async function loadUsers() {
  const tbody = $("#users-table");
  tbody.innerHTML = `
    <tr><td colspan="3" class="empty-state">Loading users...</td></tr>
  `;

  const { data, error } = await db
    .from("profiles")
    .select("id, nick, created_at")
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) {
    console.error("Users error:", error);
    tbody.innerHTML = `
      <tr><td colspan="3" class="empty-state">Could not load users.</td></tr>
    `;
    return;
  }

  profilesCache = data || [];
  renderUsers(profilesCache);
}

function renderUsers(users) {
  const tbody = $("#users-table");
  tbody.replaceChildren();

  if (!users.length) {
    tbody.innerHTML = `
      <tr><td colspan="3" class="empty-state">No users found.</td></tr>
    `;
    return;
  }

  users.forEach((user) => {
    const tr = document.createElement("tr");

    const nameCell = document.createElement("td");
    nameCell.textContent = user.nick || "Unknown";

    const idCell = document.createElement("td");
    idCell.textContent = user.id || "—";

    const dateCell = document.createElement("td");
    dateCell.textContent = formatDate(user.created_at);

    tr.append(nameCell, idCell, dateCell);
    tbody.appendChild(tr);
  });
}

$("#user-search").addEventListener("input", (event) => {
  const query = event.target.value.trim().toLowerCase();

  const filtered = profilesCache.filter((user) => {
    return (
      String(user.nick || "").toLowerCase().includes(query) ||
      String(user.id || "").toLowerCase().includes(query)
    );
  });

  renderUsers(filtered);
});

/* ROLES */

async function loadRoles() {
  const tbody = $("#roles-table");
  tbody.innerHTML = `
    <tr><td colspan="3" class="empty-state">Loading roles...</td></tr>
  `;

  const { data, error } = await db.rpc("admin_list_roles");

  if (error) {
    console.error("Roles error:", error);
    tbody.innerHTML = `
      <tr><td colspan="3" class="empty-state">Role system is not configured yet.</td></tr>
    `;
    return;
  }

  tbody.replaceChildren();

  if (!Array.isArray(data) || data.length === 0) {
    tbody.innerHTML = `
      <tr><td colspan="3" class="empty-state">No administrator roles found.</td></tr>
    `;
    return;
  }

  data.forEach((item) => {
    const tr = document.createElement("tr");

    const name = document.createElement("td");
    name.textContent = item.nick || item.user_id || "Unknown";

    const role = document.createElement("td");
    role.textContent = item.role || "admin";

    const status = document.createElement("td");
    status.textContent = "Active";

    tr.append(name, role, status);
    tbody.appendChild(tr);
  });
}

/* AUDIT LOG */

async function loadAuditLog() {
  const tbody = $("#audit-table");
  tbody.innerHTML = `
    <tr><td colspan="3" class="empty-state">Loading audit log...</td></tr>
  `;

  const { data, error } = await db.rpc("admin_get_audit_log");

  if (error) {
    console.error("Audit log error:", error);
    tbody.innerHTML = `
      <tr><td colspan="3" class="empty-state">Audit log is not configured yet.</td></tr>
    `;
    return;
  }

  tbody.replaceChildren();

  if (!Array.isArray(data) || data.length === 0) {
    tbody.innerHTML = `
      <tr><td colspan="3" class="empty-state">No activity recorded yet.</td></tr>
    `;
    return;
  }

  data.forEach((item) => {
    const tr = document.createElement("tr");

    const action = document.createElement("td");
    action.textContent = item.action || "Unknown action";

    const actor = document.createElement("td");
    actor.textContent = item.actor_nick || item.actor_id || "Unknown";

    const date = document.createElement("td");
    date.textContent = formatDate(item.created_at);

    tr.append(action, actor, date);
    tbody.appendChild(tr);
  });
}

/* LOGOUT */

logoutButton.addEventListener("click", async () => {
  const { error } = await db.auth.signOut();

  if (error) {
    console.error("Logout error:", error);
    showToast("Could not sign out.");
    return;
  }

  currentUser = null;
  currentProfile = null;
  profilesCache = [];

  showLogin();
  showToast("Signed out.");
});

/* SESSION RESTORE */

db.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") {
    currentUser = null;
    currentProfile = null;
    profilesCache = [];
    showLogin();
  }
});

async function restoreSession() {
  const { data, error } = await db.auth.getSession();

  if (error) {
    console.error("Session error:", error);
    showLogin();
    return;
  }

  if (data.session?.user) {
    await verifyAdminAccess(data.session.user);
  } else {
    showLogin();
  }
}

/* START */

if (
  SUPABASE_KEY === "PASTE_YOUR_CURRENT_PUBLISHABLE_KEY_HERE" ||
  !SUPABASE_KEY
) {
  showError("Add your current Supabase Publishable key in script.js.");
} else {
  restoreSession();
}

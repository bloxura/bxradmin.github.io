"use strict";

/* BXR ADMIN CONFIG */

const SUPABASE_URL = "https://caintdyewpyvarjtumzf.supabase.co";
const SUPABASE_KEY = "sb_publishable_bUrir58QOO5DXggt-ZF9PQ_ikEpa943";
const AUTH_DOMAIN = "@accounts.better18.invalid";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const $ = (selector) => document.querySelector(selector);

const loginScreen = $("#login-screen");
const dashboard = $("#dashboard");
const loginForm = $("#login-form");
const loginError = $("#login-error");
const logoutButton = $("#logout-btn");

let currentUser = null;
let currentProfile = null;
let profilesCache = [];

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
    showError("Admin verification is not configured yet.");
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

  if (error) console.error("Profile error:", error);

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
});

/* OVERVIEW */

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
    <tr><td colspan="4" class="empty-state">Loading users...</td></tr>
  `;

  const { data, error } = await db
    .from("profiles")
    .select("id, nick, created_at, is_verified")
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) {
    console.error("Users error:", error);
    tbody.innerHTML = `
      <tr><td colspan="4" class="empty-state">Could not load users.</td></tr>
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
      <tr><td colspan="4" class="empty-state">No users found.</td></tr>
    `;
    return;
  }

  users.forEach((user) => {
    const tr = document.createElement("tr");

    const nameCell = document.createElement("td");
    nameCell.textContent = user.nick || "Unknown";

    if (user.is_verified) {
      const badge = document.createElement("span");
      badge.className = "verified-badge";
      badge.innerHTML = `
        <svg viewBox="0 0 24 24" aria-label="Verified">
          <path d="M5 12.5L10 17L19 7"></path>
        </svg>
      `;
      nameCell.appendChild(badge);
    }

    const idCell = document.createElement("td");
    idCell.textContent = user.id || "—";

    const dateCell = document.createElement("td");
    dateCell.textContent = formatDate(user.created_at);

    const actionCell = document.createElement("td");
    const button = document.createElement("button");

    button.className = user.is_verified
      ? "verification-button remove"
      : "verification-button give";

    button.textContent = user.is_verified
      ? "Remove Verified"
      : "Give Verified";

    button.addEventListener("click", async () => {
      button.disabled = true;

      const nextState = !user.is_verified;

      const { error } = await db.rpc("admin_set_verified", {
        target_user_id: user.id,
        verified: nextState
      });

      if (error) {
        console.error("Verification error:", error);
        showToast("Verification update failed: " + error.message);
        button.disabled = false;
        return;
      }

      showToast(
        nextState
          ? "LWK Verified granted!"
          : "LWK Verified removed."
      );

      await loadUsers();
    });

    actionCell.appendChild(button);
    tr.append(nameCell, idCell, dateCell, actionCell);
    tbody.appendChild(tr);
  });
}

$("#user-search").addEventListener("input", (event) => {
  const query = event.target.value.trim().toLowerCase();

  const filtered = profilesCache.filter((user) =>
    String(user.nick || "").toLowerCase().includes(query) ||
    String(user.id || "").toLowerCase().includes(query)
  );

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
      <tr><td colspan="3" class="empty-state">Could not load roles.</td></tr>
    `;
    return;
  }

  tbody.replaceChildren();

  if (!data || !data.length) {
    tbody.innerHTML = `
      <tr><td colspan="3" class="empty-state">No administrator roles found.</td></tr>
    `;
    return;
  }

  data.forEach((item) => {
    const tr = document.createElement("tr");

    const userCell = document.createElement("td");
    userCell.textContent =
      item.nick || item.username || item.user_id || item.id || "Unknown";

    const roleCell = document.createElement("td");
    roleCell.textContent = item.role || item.role_name || "Admin";

    const statusCell = document.createElement("td");
    statusCell.textContent = "Active";

    tr.append(userCell, roleCell, statusCell);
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
      <tr><td colspan="3" class="empty-state">Could not load audit log.</td></tr>
    `;
    return;
  }

  tbody.replaceChildren();

  if (!data || !data.length) {
    tbody.innerHTML = `
      <tr><td colspan="3" class="empty-state">No audit entries found.</td></tr>
    `;
    return;
  }

  data.forEach((item) => {
    const tr = document.createElement("tr");

    const actionCell = document.createElement("td");
    actionCell.textContent = item.action || "Administrative action";

    const actorCell = document.createElement("td");
    actorCell.textContent =
      item.actor_nick ||
      item.actor_username ||
      item.actor_id ||
      "Unknown";

    const dateCell = document.createElement("td");
    dateCell.textContent = formatDate(
      item.created_at || item.timestamp
    );

    tr.append(actionCell, actorCell, dateCell);
    tbody.appendChild(tr);
  });
}

/* LOGOUT */

logoutButton.addEventListener("click", async () => {
  await db.auth.signOut();
  currentUser = null;
  currentProfile = null;
  showLogin();
});

/* SESSION RESTORE */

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

if (!SUPABASE_KEY) {
  showError("Add your current Supabase Publishable key in script.js.");
} else {
  restoreSession();
}

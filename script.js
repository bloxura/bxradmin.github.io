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

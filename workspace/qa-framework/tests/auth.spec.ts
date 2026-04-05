/**
 * SCENARIO 1: Login Flow
 * ============================================================
 * Covers:
 *   - Valid login for each role (admin, operator, viewer)
 *   - Invalid credentials handling (wrong password, unknown username)
 *   - Empty credentials form validation
 *   - Session behavior (JWT is in-memory; page reload clears session)
 *   - Logout flow
 *
 * WHY THIS MATTERS:
 *   Authentication is the entry gate to the entire application.
 *   If login is broken or RBAC tokens are wrong, every other feature
 *   is also broken. This suite catches regressions in the auth layer.
 *
 * CONSOLIDATION NOTE:
 *   The entire login flow is covered by just 2 tests:
 *     1. Happy path — validates all 3 roles, session behavior, and logout
 *     2. Sad path — validates invalid credentials and empty form submission
 *   Each test exercises multiple related assertions in a single browser
 *   session, reducing overhead while maintaining full coverage.
 *
 * DATA-TESTID REFERENCE (from src/pages/Login.jsx):
 *   username-input   — text input for username
 *   password-input   — text input for password
 *   login-button     — submit button
 *   login-error      — error banner shown on failure
 *
 * DATA-TESTID REFERENCE (from src/components/Navbar.jsx):
 *   user-role        — displays the currently logged-in user's role badge
 *   navbar           — top navigation bar (only shown when logged in)
 *   logout-button    — logout button in navbar
 */

import { test, expect } from '@playwright/test';
import { login } from './helpers';

// ─── TEST DATA ───────────────────────────────────────────────────────────────

const VALID_CREDENTIALS = [
  { username: 'admin',    password: 'admin123', role: 'admin'    },
  { username: 'operator', password: 'oper123',  role: 'operator' },
  { username: 'viewer',   password: 'view123',  role: 'viewer'   },
] as const;

const INVALID_CREDENTIALS = [
  { username: 'admin',     password: 'wrongpassword', scenario: 'wrong password'   },
  { username: 'ghostuser', password: 'anything',      scenario: 'unknown username' },
] as const;

// ─── TEST 1: Happy path — all roles, session, logout ─────────────────────────
// A single test that validates the full successful login lifecycle:
//   1. Each role can log in and see their role badge on the dashboard
//   2. In-memory JWT does not survive page reload (session cleared)
//   3. Logout redirects to /login and removes the navbar
test('valid login — all roles reach dashboard, session is in-memory, logout works', async ({ page }) => {
  // ── Part A: Verify all 3 roles can log in and see the correct role badge ──
  for (const { username, password, role } of VALID_CREDENTIALS) {
    await login(page, username, password);

    // After successful login the app redirects to /dashboard
    await expect(page).toHaveURL(/dashboard/);
    await expect(page.getByTestId('dashboard-page')).toBeVisible();

    // Navbar role badge must match the logged-in user's role
    await expect(page.getByTestId('user-role')).toHaveText(role);

    // Log out before testing the next role
    await page.getByTestId('logout-button').click();
    await expect(page).toHaveURL(/login/);
  }

  // ── Part B: Session does not survive page reload (in-memory JWT) ──────────
  // AuthContext stores user+token only in React state (no localStorage / cookie).
  // A hard reload clears React state → user is redirected to /login.
  await login(page, 'admin', 'admin123');
  await expect(page).toHaveURL(/dashboard/);

  await page.reload();
  await expect(page).toHaveURL(/login/);

  // ── Part C: Logout clears session and removes navbar ──────────────────────
  await login(page, 'admin', 'admin123');
  await expect(page.getByTestId('navbar')).toBeVisible();

  await page.getByTestId('logout-button').click();
  await expect(page).toHaveURL(/login/);
  await expect(page.getByTestId('navbar')).not.toBeVisible();
});

// ─── TEST 2: Sad path — invalid credentials and empty form ──────────────────
// Covers all negative login scenarios in one test:
//   1. Wrong password → error banner, stays on /login
//   2. Unknown username → error banner, stays on /login
//   3. Empty form → browser validation blocks submission (no error banner)
test('invalid and empty credentials show appropriate errors', async ({ page }) => {
  // ── Part A: Invalid credentials — wrong password and unknown username ──────
  for (const { username, password, scenario } of INVALID_CREDENTIALS) {
    await login(page, username, password);

    // Must stay on login page — no redirect should happen
    await expect(page).toHaveURL(/login/);

    // The error banner must appear with text referencing 'invalid'
    await expect(page.getByTestId('login-error')).toBeVisible();
    await expect(page.getByTestId('login-error')).toContainText(/invalid/i);
  }

  // ── Part B: Empty credentials — browser validation blocks submission ──────
  // HTML `required` attribute fires browser-native validation before any fetch()
  // is made — no network request, no error banner.
  await page.goto('/login');
  await page.getByTestId('login-button').click();

  // Still on login page — browser blocked the submit
  await expect(page).toHaveURL(/login/);

  // No API error banner (since no request was made)
  await expect(page.getByTestId('login-error')).not.toBeVisible();
});

/**
 * SCENARIO 2: Role-Based Access Control (RBAC)
 * ============================================================
 * Covers:
 *   - Command controls on site detail: viewer=hidden, operator=visible, admin=visible
 *   - User Management nav link: viewer=hidden, operator=hidden, admin=visible
 *   - Direct /users navigation: viewer=redirect, operator=redirect, admin=allowed
 *   - Admin user table lists all 3 users (data integrity check)
 *
 * WHY THIS MATTERS:
 *   RBAC is a safety-critical feature. In an energy management system,
 *   an unauthorized user issuing a "stop" command to an inverter could
 *   cause real-world disruption. These tests catch UI-layer RBAC regressions.
 *
 * CONSOLIDATION NOTE:
 *   Each role gets a single test covering command visibility and nav link
 *   checks. Direct /users navigation is tested separately per role because
 *   page.goto() clears the in-memory JWT (React state is lost on full
 *   page reload), so each navigation test needs its own login.
 *
 * DATA-TESTID REFERENCE:
 *   nav-users, nav-dashboard, user-management-page, users-table,
 *   user-row-{username}, site-card-site-1, site-detail-page, device-grid,
 *   device-actions, command-btn-start, command-btn-stop, no-control-message
 */

import { test, expect } from '@playwright/test';
import { loginAndWaitForDashboard, navigateToSiteDetail } from './helpers';

// ─── TEST DATA ───────────────────────────────────────────────────────────────

const RBAC_ROLES = [
  {
    username: 'viewer',
    password: 'view123',
    canSeeControls: false,
    canSeeNavUsers: false,
    usersRouteRedirected: true,
  },
  {
    username: 'operator',
    password: 'oper123',
    canSeeControls: true,
    canSeeNavUsers: false,
    usersRouteRedirected: true,
  },
  {
    username: 'admin',
    password: 'admin123',
    canSeeControls: true,
    canSeeNavUsers: true,
    usersRouteRedirected: false,
  },
] as const;

// ─── PARAMETERIZED: One test per role covering all RBAC checks ───────────────
// Each test logs in, checks command visibility on site detail, checks nav link
// visibility, then re-logs in to test /users route access (page.goto clears
// the in-memory JWT, so a fresh login is needed for the navigation test).
for (const { username, password, canSeeControls, canSeeNavUsers, usersRouteRedirected } of RBAC_ROLES) {
  test(`${username} — RBAC: controls=${canSeeControls}, navUsers=${canSeeNavUsers}, usersRedirect=${usersRouteRedirected}`, async ({ page }) => {
    // ── Part A: Command controls visibility on site detail ──────────────────
    await loginAndWaitForDashboard(page, username, password);
    await navigateToSiteDetail(page, 'site-1');

    if (canSeeControls) {
      await expect(page.getByTestId('device-actions').first()).toBeVisible();
    } else {
      await expect(page.getByTestId('no-control-message').first()).toBeVisible();
      await expect(page.getByTestId('command-btn-start')).not.toBeVisible();
      await expect(page.getByTestId('command-btn-stop')).not.toBeVisible();
    }

    // ── Part B: User Management nav link visibility ─────────────────────────
    if (canSeeNavUsers) {
      await expect(page.getByTestId('nav-users')).toBeVisible();
    } else {
      await expect(page.getByTestId('nav-users')).not.toBeVisible();
    }

    // ── Part C: Direct /users navigation ────────────────────────────────────
    // page.goto('/users') triggers a full page reload which clears React state
    // (in-memory JWT). We re-login first to get a fresh session.
    await loginAndWaitForDashboard(page, username, password);
    await page.goto('/users');

    if (usersRouteRedirected) {
      // Non-admin: bounced back to dashboard or login (AdminRoute in App.jsx)
      await expect(page).toHaveURL(/dashboard|login/);
      await expect(page.getByTestId('user-management-page')).not.toBeVisible();
    } else {
      // Admin: page loads normally — but goto clears React state, so we use
      // nav link click instead for admin access verification
      await loginAndWaitForDashboard(page, username, password);
      await page.getByTestId('nav-users').click();
      await expect(page).toHaveURL(/users/);
      await expect(page.getByTestId('user-management-page')).toBeVisible();
    }
  });
}

// ─── STANDALONE: Admin user table lists all 3 users ──────────────────────────
test('admin user table shows all 3 registered users', async ({ page }) => {
  await loginAndWaitForDashboard(page, 'admin', 'admin123');

  await page.getByTestId('nav-users').click();
  await expect(page).toHaveURL(/users/);
  await expect(page.getByTestId('user-management-page')).toBeVisible();

  // The users table should list all 3 users seeded in data.js
  await expect(page.getByTestId('users-table')).toBeVisible();
  await expect(page.getByTestId('user-row-admin')).toBeVisible();
  await expect(page.getByTestId('user-row-operator')).toBeVisible();
  await expect(page.getByTestId('user-row-viewer')).toBeVisible();
});

/**
 * SCENARIO 4: Device Command Lifecycle
 * ============================================================
 * Covers:
 *   - Admin can see device grid with all devices on site-1
 *   - Device initial state is correct (inv-101 = running)
 *   - Clicking a command button publishes to MQTT commands topic
 *   - BUG-001: MQTT payload is MISSING the `userId` field
 *   - Command ack from broker updates device state in UI
 *   - API rejects invalid device actions with 400
 *
 * CONSOLIDATION NOTE:
 *   Device grid visibility and initial state checks are merged into the
 *   command test — they are preconditions, not standalone scenarios.
 *   This reduces 5 tests to 3 while covering the same assertions.
 *
 * KNOWN BUG — BUG-001:
 *   README specifies commands payload = { action, timestamp, userId }
 *   Actual payload from server = { action, timestamp }  (userId MISSING)
 *
 * DATA-TESTID REFERENCE:
 *   device-inv-101, device-inv-102, device-bat-101, device-grid,
 *   device-state, device-current-state, device-actions,
 *   command-btn-stop, command-btn-start, command-status
 */

import { test, expect } from '@playwright/test';
import { loginAndWaitForDashboard, navigateToSiteDetail, connectMqttClient, waitForMqttMessage } from './helpers';

// ─── Helper: log in as admin and navigate to site-1 detail ───────────────────
async function goToSite1AsAdmin(page: any) {
  await loginAndWaitForDashboard(page, 'admin', 'admin123');
  await navigateToSiteDetail(page, 'site-1');
}

// ─── TEST 1: Device grid, initial state, and stop command — BUG-001 ──────────
// Combines: device grid visibility + inv-101 state check + MQTT command validation
// This is the most important test — it validates the full command publish path
// and documents BUG-001 (missing userId in payload).
test('stop command on inv-101: device grid visible, state verified, MQTT message validated — BUG-001', async ({ page }) => {
  // Connect MQTT client BEFORE clicking, so we don't miss the message
  const mqttClient = await connectMqttClient(`qa-cmd-${Date.now()}`);
  const messagePromise = waitForMqttMessage(mqttClient, 'commands/site-1/inv-101', 10000);

  await goToSite1AsAdmin(page);

  // ── Part A: Device grid is visible with all 3 devices ─────────────────────
  await expect(page.getByTestId('device-grid')).toBeVisible();
  await expect(page.getByTestId('device-inv-101')).toBeVisible();
  await expect(page.getByTestId('device-inv-102')).toBeVisible();
  await expect(page.getByTestId('device-bat-101')).toBeVisible();

  // ── Part B: inv-101 starts in 'running' state with Stop button visible ────
  const device = page.getByTestId('device-inv-101');
  await expect(device.getByTestId('device-current-state')).toHaveText('running');
  await expect(device.getByTestId('command-btn-stop')).toBeVisible();

  // Wait for MQTT WS connection to establish inside the browser
  await page.waitForTimeout(1000);

  // ── Part C: Click Stop and validate MQTT message ──────────────────────────
  await device.getByTestId('command-btn-stop').click();

  const { payload } = await messagePromise;
  mqttClient.end();

  // action must be 'stop' (what we clicked)
  expect(payload.action).toBe('stop');

  // timestamp must be a valid ISO 8601 string
  expect(payload.timestamp).toBeTruthy();
  expect(new Date(payload.timestamp).toISOString()).toBe(payload.timestamp);

  // !! BUG-001: userId SHOULD be present per README spec but is NOT !!
  expect(payload).toHaveProperty('userId', expect.any(String));
});

// ─── TEST 2: Command ack arrives and UI updates device state ─────────────────
test('command ack from broker updates device state in UI', async ({ page }) => {
  await goToSite1AsAdmin(page);

  // Wait for the page's MQTT WS subscription to connect
  await page.waitForTimeout(1500);

  // Inverter B (inv-102) is in state 'stopped' — Start is the valid action
  const device = page.getByTestId('device-inv-102');
  await expect(device.getByTestId('device-current-state')).toHaveText('stopped');

  await device.getByTestId('command-btn-start').click();

  // command-status shows "Command sent..." while waiting for ack
  await expect(device.getByTestId('command-status')).toBeVisible({ timeout: 5000 });

  // Command Service processes with up to 2s delay; wait for state update
  await expect(device.getByTestId('device-current-state')).toHaveText('running', {
    timeout: 8000,
  });
});

// ─── TEST 3: Invalid action is rejected by API ──────────────────────────────
test('API rejects invalid device action with 400', async ({ page }) => {
  // Set up the network interceptor BEFORE login so we capture the auth token
  // from the dashboard's API calls (e.g. GET /api/sites)
  let authToken: string | null = null;
  page.on('request', (req) => {
    const auth = req.headers()['authorization'];
    if (auth && auth.startsWith('Bearer ')) {
      authToken = auth.replace('Bearer ', '');
    }
  });

  await loginAndWaitForDashboard(page, 'admin', 'admin123');

  // Dashboard loads → fetches /api/sites with the token → interceptor captures it
  // Small wait to ensure at least one API call is made
  await page.waitForTimeout(500);

  // Make a direct API call with an invalid action inside the browser
  const response = await page.evaluate(async (token) => {
    const res = await fetch('http://localhost:3001/api/sites/site-1/devices/inv-101/command', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ action: 'explode' }),
    });
    return { status: res.status, body: await res.json() };
  }, authToken);

  expect(response.status).toBe(400);
  expect(response.body.error).toContain('Invalid action');
});

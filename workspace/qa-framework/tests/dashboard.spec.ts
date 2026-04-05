/**
 * SCENARIO 3: Site Dashboard Data
 * ============================================================
 * Covers:
 *   - Site list renders with correct number of sites (3 total)
 *   - Each site card shows name, location, status, power, battery fields
 *   - Site card displays correct data (site name matches seed data)
 *   - Clicking a site card navigates to its detail page
 *   - Site detail shows telemetry panel (power, battery, capacity)
 *   - Back-to-dashboard link returns to the dashboard
 *   - MQTT telemetry update: UI refreshes when a new telemetry message arrives
 *
 * CONSOLIDATION NOTE:
 *   Related assertions are grouped into flow-based tests:
 *     1. Dashboard rendering — site cards, fields, and data in one pass
 *     2. Site detail navigation — drill-down, telemetry panel, and back link
 *     3. MQTT telemetry — real-time update (separate concern, kept standalone)
 *
 * DATA-TESTID REFERENCE:
 *   dashboard-page, site-grid, site-card-{id}, site-name, site-location,
 *   site-status, site-power, site-battery, site-detail-page, telemetry-panel,
 *   telemetry-power, telemetry-battery, telemetry-capacity, back-to-dashboard
 */

import { test, expect } from '@playwright/test';
import mqtt from 'mqtt';
import { loginAndWaitForDashboard, navigateToSiteDetail } from './helpers';

// ─── TEST 1: Dashboard renders all sites with correct fields and data ────────
// Combines: site card count + field visibility + correct data content
test('dashboard renders all sites with correct fields and data', async ({ page }) => {
  await loginAndWaitForDashboard(page, 'admin', 'admin123');

  // Verify the site grid container is present
  await expect(page.getByTestId('site-grid')).toBeVisible();

  // All 3 known site IDs must render as cards
  await expect(page.getByTestId('site-card-site-1')).toBeVisible();
  await expect(page.getByTestId('site-card-site-2')).toBeVisible();
  await expect(page.getByTestId('site-card-site-3')).toBeVisible();

  // Scope to site-1's card — verify all fields are rendered with correct data
  const card = page.getByTestId('site-card-site-1');
  await expect(card.getByTestId('site-name')).toBeVisible();
  await expect(card.getByTestId('site-location')).toBeVisible();
  await expect(card.getByTestId('site-status')).toBeVisible();
  await expect(card.getByTestId('site-power')).toBeVisible();
  await expect(card.getByTestId('site-battery')).toBeVisible();

  // data.js seeds site-1 as 'Riverside Solar Farm' — verify content
  await expect(card.getByTestId('site-name')).toHaveText('Riverside Solar Farm');
});

// ─── TEST 2: Site detail navigation — drill-down, telemetry, back link ───────
// Combines: click card → site detail page → telemetry panel → back to dashboard
test('site detail navigation: drill-down, telemetry panel, back link', async ({ page }) => {
  await loginAndWaitForDashboard(page, 'admin', 'admin123');

  // ── Part A: Clicking site-1 card navigates to site detail ─────────────────
  await navigateToSiteDetail(page, 'site-1');
  await expect(page).toHaveURL(/sites\/site-1/);

  // ── Part B: Site detail shows telemetry panel with all metrics ─────────────
  await expect(page.getByTestId('telemetry-panel')).toBeVisible();
  await expect(page.getByTestId('telemetry-power')).toBeVisible();
  await expect(page.getByTestId('telemetry-battery')).toBeVisible();
  await expect(page.getByTestId('telemetry-capacity')).toBeVisible();

  // Capacity for site-1 is seeded as 5000 kW — verify it's rendered
  await expect(page.getByTestId('telemetry-capacity')).toContainText('5,000');

  // ── Part C: Back link returns to dashboard ────────────────────────────────
  await page.getByTestId('back-to-dashboard').click();
  await expect(page).toHaveURL(/dashboard/);
  await expect(page.getByTestId('dashboard-page')).toBeVisible();
});

// ─── TEST 3: MQTT telemetry update refreshes site detail UI ──────────────────
// Verifies the real-time update path: publish telemetry via TCP → browser
// receives via WebSocket → React state updates → UI value changes.
test('MQTT telemetry publish updates site detail power display', async ({ page }) => {
  await loginAndWaitForDashboard(page, 'admin', 'admin123');
  await navigateToSiteDetail(page, 'site-1');

  // Give the page's MQTT WebSocket connection time to establish
  await page.waitForTimeout(1000);

  // Publish a telemetry message with a distinctive value (9,999 kW)
  const testPayload = {
    siteId: 'site-1',
    powerOutput: 9999,
    batterySOC: 55,
    status: 'online',
    timestamp: new Date().toISOString(),
  };

  const client = mqtt.connect('mqtt://localhost:1883', {
    clientId: `test-telemetry-${Date.now()}`,
  });

  await new Promise<void>((resolve, reject) => {
    client.on('connect', () => resolve());
    client.on('error', reject);
    setTimeout(() => reject(new Error('MQTT connect timeout')), 5000);
  });

  await new Promise<void>((resolve, reject) => {
    client.publish(
      'sites/site-1/telemetry',
      JSON.stringify(testPayload),
      { qos: 0 },
      (err) => (err ? reject(err) : resolve())
    );
  });

  client.end();

  // Playwright's retry mechanism polls until the text matches
  await expect(page.getByTestId('telemetry-power')).toContainText('9,999', { timeout: 10000 });
});

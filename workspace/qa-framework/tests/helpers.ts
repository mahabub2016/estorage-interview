/**
 * Shared Test Helpers
 * ============================================================
 * Single source of truth for utilities used across all spec files.
 *
 * WHY THIS FILE EXISTS:
 *   Test design principle: a helper that is duplicated in N files must be
 *   updated N times when the underlying feature changes. By centralising
 *   login and MQTT utilities here, every spec imports the same function.
 *   Change the login flow once → all tests stay green.
 *
 * EXPORTS:
 *   Auth helpers
 *     login(page, username, password)               — fills & submits the form only
 *     loginAndWaitForDashboard(page, username, password) — login + wait for dashboard
 *
 *   MQTT helpers
 *     connectMqttClient(clientId?)                  — connects via TCP, returns client
 *     waitForMqttMessage(client, topicFilter, ms)   — resolves on first matching message
 */

import { type Page, type APIRequestContext, expect } from '@playwright/test';
import mqtt from 'mqtt';

// ─── Auth helpers ────────────────────────────────────────────────────────────

/**
 * Fill and submit the login form. Does NOT assert success — callers handle that
 * based on whether they expect a valid or invalid credential scenario.
 */
export async function login(page: Page, username: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('username-input').fill(username);
  await page.getByTestId('password-input').fill(password);
  await page.getByTestId('login-button').click();
}

/**
 * Log in and wait until the dashboard page wrapper is visible.
 * Use this in tests that need to start from an authenticated, dashboard state.
 */
export async function loginAndWaitForDashboard(
  page: Page,
  username: string,
  password: string
): Promise<void> {
  await login(page, username, password);
  await expect(page.getByTestId('dashboard-page')).toBeVisible();
}

/**
 * Navigate from the dashboard to a site's detail page by clicking its card.
 * Reused across rbac, dashboard, and device-command specs.
 */
export async function navigateToSiteDetail(page: Page, siteId: string): Promise<void> {
  await page.getByTestId(`site-card-${siteId}`).click();
  await expect(page.getByTestId('site-detail-page')).toBeVisible();
}

// ─── MQTT helpers ─────────────────────────────────────────────────────────────

/**
 * Connect an MQTT client to the TCP broker (mqtt://localhost:1883) and resolve
 * when the connection is established. Rejects after 6 seconds if no connection.
 *
 * WHY TCP not WebSocket: test code runs in Node.js; the `mqtt` npm package uses
 * the TCP port (1883). Browser clients use the WS port (9884). Both connect to
 * the same Aedes broker, so publishing via TCP reaches browser WS subscribers.
 */
export function connectMqttClient(clientId?: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const client = mqtt.connect('mqtt://localhost:1883', {
      clientId: clientId || `qa-mqtt-${Date.now()}`,
      connectTimeout: 5000,
    });
    client.on('connect', () => resolve(client));
    client.on('error', reject);
    setTimeout(() => reject(new Error('MQTT connect timeout')), 6000);
  });
}

/**
 * Subscribe to a topic filter and resolve with the first message received.
 * Rejects if no message arrives within `timeoutMs` milliseconds.
 *
 * Returns: { topic: string; payload: any }  (payload is JSON-parsed)
 */
export function waitForMqttMessage(
  client: any,
  topicFilter: string,
  timeoutMs = 15000
): Promise<{ topic: string; payload: any }> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`No message on '${topicFilter}' within ${timeoutMs}ms`)),
      timeoutMs
    );

    client.subscribe(topicFilter, { qos: 0 }, (err: any) => {
      if (err) {
        clearTimeout(timer);
        reject(new Error(`Subscribe failed: ${err.message}`));
      }
    });

    client.on('message', (topic: string, message: Buffer) => {
      clearTimeout(timer);
      try {
        resolve({ topic, payload: JSON.parse(message.toString()) });
      } catch (parseErr) {
        reject(new Error(`JSON parse error on topic ${topic}: ${(parseErr as Error).message}`));
      }
    });
  });
}

/**
 * Publish a JSON payload to an MQTT topic. Wraps the callback-based
 * client.publish into a Promise so callers can simply `await` it.
 */
export function publishMqttMessage(client: any, topic: string, payload: object): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    client.publish(topic, JSON.stringify(payload), { qos: 0 }, (err: any) =>
      err ? reject(err) : resolve()
    );
  });
}

/**
 * Log in via the REST API (no browser needed). Returns the JWT token string.
 * Use this in API-only / MQTT-only tests that don't need a browser page.
 */
export async function loginViaApi(
  request: APIRequestContext,
  username: string,
  password: string
): Promise<string> {
  const res = await request.post('http://localhost:3001/api/auth/login', {
    data: { username, password },
  });
  const { token } = await res.json();
  return token;
}

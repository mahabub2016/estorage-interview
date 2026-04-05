/**
 * MQTT Integration Tests
 * ============================================================
 * Covers:
 *   - Telemetry topic (sites/{siteId}/telemetry) publishes valid payloads
 *   - All 3 sites publish telemetry within the simulator interval
 *   - Command topic (commands/{siteId}/{deviceId}) receives messages on command send
 *   - Ack topic (commands/{siteId}/{deviceId}/ack) receives acknowledgment
 *   - Multiple concurrent MQTT clients can connect and subscribe
 *
 * CONSOLIDATION NOTE:
 *   - Telemetry schema validation and coverage are merged into one test:
 *     collect messages from all 3 sites and validate schema on each.
 *   - Command publish and ack are merged into one end-to-end flow test:
 *     send command → verify command message → verify ack message.
 *   This reduces 5 tests to 3 while covering the same assertions.
 *
 * MQTT BROKER: Aedes (embedded in server/index.js)
 *   TCP port:       1883  (for test clients / backend services)
 *   WebSocket port: 9884  (for browser clients)
 *
 * TOPIC SPECIFICATIONS:
 *   sites/{siteId}/telemetry     → { siteId, powerOutput, batterySOC, status, timestamp }
 *   commands/{siteId}/{deviceId} → { action, timestamp, userId }  ← BUG: userId missing
 *   commands/{siteId}/{deviceId}/ack → { status, reason, deviceId, action, timestamp }
 */

import { test, expect } from '@playwright/test';
import { connectMqttClient, waitForMqttMessage, loginViaApi } from './helpers';

// ─── TEST 1: Telemetry publishes valid payloads for all 3 sites ─────────────
// Combines: payload schema validation + all-sites coverage check.
// Collects messages until all 3 sites are seen, then validates schema on each.
test('telemetry publishes valid payloads for all 3 sites', async () => {
  const client = await connectMqttClient('qa-telemetry-combined');

  // Collect messages from all 3 sites, storing the last payload per site
  const payloads = new Map<string, any>();

  await new Promise<void>((resolve, reject) => {
    const done = setTimeout(() => resolve(), 15000); // max wait 15s

    client.subscribe('sites/+/telemetry', { qos: 0 }, (err: any) => {
      if (err) {
        clearTimeout(done);
        reject(err);
      }
    });

    client.on('message', (_topic: string, message: Buffer) => {
      try {
        const payload = JSON.parse(message.toString());
        payloads.set(payload.siteId, payload);
        // Resolve early once all 3 sites are seen
        if (payloads.size === 3) {
          clearTimeout(done);
          resolve();
        }
      } catch {
        // skip malformed message
      }
    });
  });

  client.end();

  // All 3 sites must have published telemetry
  expect(payloads.has('site-1')).toBe(true);
  expect(payloads.has('site-2')).toBe(true);
  expect(payloads.has('site-3')).toBe(true);

  // Validate schema on each received payload
  for (const [siteId, payload] of payloads) {
    expect(typeof payload.siteId).toBe('string');
    expect(payload.siteId).toBe(siteId);

    // powerOutput is the current power generation in kW
    expect(typeof payload.powerOutput).toBe('number');
    expect(payload.powerOutput).toBeGreaterThanOrEqual(0);

    // batterySOC (State of Charge) is a percentage 0-100
    expect(typeof payload.batterySOC).toBe('number');
    expect(payload.batterySOC).toBeGreaterThanOrEqual(0);
    expect(payload.batterySOC).toBeLessThanOrEqual(100);

    // status is one of: 'online', 'offline', 'fault'
    expect(['online', 'offline', 'fault']).toContain(payload.status);

    // timestamp must be an ISO 8601 string
    expect(typeof payload.timestamp).toBe('string');
    expect(new Date(payload.timestamp).toISOString()).toBe(payload.timestamp);
  }
});

// ─── TEST 2: Command flow — publish + ack end-to-end — BUG-001 ──────────────
// Combines: command topic message validation + ack topic validation.
// Sends a command via API, verifies MQTT command message, then verifies ack.
// Also documents BUG-001 (missing userId in command payload).
test('command flow: POST publishes MQTT message and ack is received — BUG-001', async ({ request }) => {
  // Step 1: Log in via API to get a JWT token
  const token = await loginViaApi(request, 'admin', 'admin123');
  expect(token).toBeTruthy();

  // Step 2: Subscribe to BOTH command and ack topics BEFORE sending
  const mqttClient = await connectMqttClient('qa-command-flow');
  const commandPromise = waitForMqttMessage(mqttClient, 'commands/site-1/inv-101', 8000);

  // Step 3: Send a command via the REST API
  const commandRes = await request.post(
    'http://localhost:3001/api/sites/site-1/devices/inv-101/command',
    {
      headers: { Authorization: `Bearer ${token}` },
      data: { action: 'stop' },
    }
  );
  expect(commandRes.ok()).toBeTruthy();

  // Step 4: Verify the command MQTT message
  const { topic: cmdTopic, payload: cmdPayload } = await commandPromise;

  expect(cmdTopic).toBe('commands/site-1/inv-101');
  expect(cmdPayload.action).toBe('stop');
  expect(cmdPayload.timestamp).toBeTruthy();
  expect(() => new Date(cmdPayload.timestamp)).not.toThrow();

  // !! BUG-001: userId SHOULD be present per README spec but is NOT !!
  expect(cmdPayload).toHaveProperty('userId');

  mqttClient.end();

  // Step 5: Send another command and verify the ack
  const mqttClient2 = await connectMqttClient('qa-ack-flow');
  const ackPromise = waitForMqttMessage(mqttClient2, 'commands/site-1/inv-102/ack', 8000);

  await request.post(
    'http://localhost:3001/api/sites/site-1/devices/inv-102/command',
    {
      headers: { Authorization: `Bearer ${token}` },
      data: { action: 'start' },
    }
  );

  // Step 6: Verify the ack MQTT message
  const { topic: ackTopic, payload: ackPayload } = await ackPromise;
  mqttClient2.end();

  expect(ackTopic).toBe('commands/site-1/inv-102/ack');
  expect(['accepted', 'rejected']).toContain(ackPayload.status);
  expect(typeof ackPayload.reason).toBe('string');
  expect(ackPayload.deviceId).toBe('inv-102');
  expect(ackPayload.action).toBe('start');
  expect(ackPayload.timestamp).toBeTruthy();
});

// ─── TEST 3: Multiple MQTT clients can connect simultaneously ────────────────
test('multiple MQTT clients can connect and subscribe simultaneously', async () => {
  const [client1, client2] = await Promise.all([
    connectMqttClient('qa-multi-1'),
    connectMqttClient('qa-multi-2'),
  ]);

  // Both subscribe to telemetry
  await Promise.all([
    new Promise<void>((resolve, reject) =>
      client1.subscribe('sites/+/telemetry', (err: any) => (err ? reject(err) : resolve()))
    ),
    new Promise<void>((resolve, reject) =>
      client2.subscribe('sites/+/telemetry', (err: any) => (err ? reject(err) : resolve()))
    ),
  ]);

  // Both clients receive the next telemetry publish
  const [msg1, msg2] = await Promise.all([
    new Promise<any>((resolve) => client1.on('message', (_: any, msg: any) => resolve(JSON.parse(msg.toString())))),
    new Promise<any>((resolve) => client2.on('message', (_: any, msg: any) => resolve(JSON.parse(msg.toString())))),
  ]);

  client1.end();
  client2.end();

  // Both should have received valid payloads
  expect(msg1.siteId).toBeTruthy();
  expect(msg2.siteId).toBeTruthy();
});

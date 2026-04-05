// ============================================================
// SolarView EMS — Telemetry & Alert Simulator
// ============================================================
// Publishes simulated telemetry data every 5 seconds and
// occasionally generates alerts on MQTT topics.

import { telemetry, sites, addAlert } from './data.js';
import { publish } from './broker.js';

function randomFluctuation(base, range) {
  return Math.round(base + (Math.random() - 0.5) * range * 2);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function publishTelemetry() {
  for (const site of sites) {
    const current = telemetry[site.id];

    // Fluctuate power output (within reasonable range based on capacity)
    current.powerOutput = clamp(
      randomFluctuation(current.powerOutput, site.capacity * 0.05),
      0,
      site.capacity
    );

    // Fluctuate battery SOC (slow drift)
    current.batterySOC = clamp(randomFluctuation(current.batterySOC, 2), 0, 100);

    // Occasionally toggle status (rare)
    if (Math.random() < 0.02) {
      current.status = current.status === 'online' ? 'fault' : 'online';
    }

    current.timestamp = new Date().toISOString();

    const payload = {
      siteId: site.id,
      powerOutput: current.powerOutput,
      batterySOC: current.batterySOC,
      status: current.status,
      timestamp: current.timestamp,
    };

    publish(`sites/${site.id}/telemetry`, payload);
  }
}

// Alert messages pool
const alertMessages = {
  critical: [
    'Battery temperature exceeding safe operating range',
    'Grid connection lost — operating in island mode',
    'Inverter overcurrent protection triggered',
  ],
  warning: [
    'Power output below expected threshold for current conditions',
    'Battery state of charge below 20%',
    'Communication latency with remote device exceeding 5s',
  ],
  info: [
    'Firmware update available for inverter controllers',
    'Scheduled maintenance window approaching',
    'Daily performance report generated',
  ],
};

function maybeGenerateAlert() {
  // ~10% chance per cycle (every 30 seconds)
  if (Math.random() > 0.1) return;

  const severities = ['critical', 'warning', 'info'];
  const severity = severities[Math.floor(Math.random() * severities.length)];
  const messages = alertMessages[severity];
  const message = messages[Math.floor(Math.random() * messages.length)];
  const site = sites[Math.floor(Math.random() * sites.length)];

  const alert = addAlert({
    siteId: site.id,
    severity,
    message,
    timestamp: new Date().toISOString(),
  });

  publish(`alerts/${site.id}`, {
    id: alert.id,
    siteId: alert.siteId,
    severity: alert.severity,
    message: alert.message,
    timestamp: alert.timestamp,
  });

  console.log(`[Telemetry Sim] Alert generated: ${severity} — ${message} (${site.name})`);
}

export function startSimulator() {
  // Publish telemetry every 5 seconds
  setInterval(publishTelemetry, 5000);

  // Check for alert generation every 30 seconds
  setInterval(maybeGenerateAlert, 30000);

  // Publish initial telemetry immediately
  publishTelemetry();

  console.log('[Telemetry Sim] Simulator started (telemetry: 5s, alerts: 30s)');
}

// ============================================================
// SolarView EMS — Express API Server
// ============================================================

import express from 'express';
import cors from 'cors';
import { startBroker, publish } from './broker.js';
import { startSimulator } from './telemetry-sim.js';
import { authenticate, authMiddleware, requireRole } from './auth.js';
import { sites, devices, telemetry, alerts, getDevicesForSite, getAlertsForSite, users } from './data.js';

const app = express();
app.use(cors());
app.use(express.json());

// ---- Auth Routes ----

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  const result = authenticate(username, password);
  if (!result) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  console.log(`[API] Login: ${username} (${result.user.role})`);
  res.json(result);
});

// ---- Sites Routes ----

app.get('/api/sites', authMiddleware, (req, res) => {
  const sitesWithTelemetry = sites.map((site) => ({
    ...site,
    ...telemetry[site.id],
  }));
  res.json(sitesWithTelemetry);
});

app.get('/api/sites/:id', authMiddleware, (req, res) => {
  const site = sites.find((s) => s.id === req.params.id);
  if (!site) {
    return res.status(404).json({ error: 'Site not found' });
  }

  const siteDevices = getDevicesForSite(site.id);
  const siteTelemetry = telemetry[site.id];

  res.json({
    ...site,
    ...siteTelemetry,
    devices: siteDevices,
  });
});

// ---- Device Command Route ----

app.post(
  '/api/sites/:siteId/devices/:deviceId/command',
  authMiddleware,
  requireRole('admin', 'operator'),
  (req, res) => {
    const { siteId, deviceId } = req.params;
    const { action } = req.body;

    const site = sites.find((s) => s.id === siteId);
    if (!site) {
      return res.status(404).json({ error: 'Site not found' });
    }

    const device = devices.find((d) => d.id === deviceId && d.siteId === siteId);
    if (!device) {
      return res.status(404).json({ error: 'Device not found' });
    }

    const validActions =
      device.type === 'inverter'
        ? ['start', 'stop']
        : ['charge', 'discharge', 'idle'];

    if (!validActions.includes(action)) {
      return res.status(400).json({
        error: `Invalid action '${action}' for ${device.type}. Valid actions: ${validActions.join(', ')}`,
      });
    }

    // Publish command to MQTT
    // *** BUG (intentional): userId field is MISSING from the payload ***
    // The spec says the payload should include { action, timestamp, userId }
    // but we're only sending { action, timestamp }
    const commandPayload = {
      action,
      timestamp: new Date().toISOString(),
      // userId: req.user.username,    // <-- intentionally omitted
    };

    publish(`commands/${siteId}/${deviceId}`, commandPayload);

    console.log(`[API] Command: ${action} → ${deviceId} @ ${siteId} (by ${req.user.username})`);
    res.json({ success: true, message: `Command '${action}' sent to ${device.name}` });
  }
);

// ---- Alerts Routes ----

app.get('/api/alerts', authMiddleware, (req, res) => {
  const { siteId } = req.query;
  if (siteId) {
    res.json(getAlertsForSite(siteId));
  } else {
    res.json(alerts);
  }
});

app.post(
  '/api/alerts/:id/acknowledge',
  authMiddleware,
  requireRole('admin', 'operator'),
  (req, res) => {
    const alert = alerts.find((a) => a.id === req.params.id);
    if (!alert) {
      return res.status(404).json({ error: 'Alert not found' });
    }

    if (alert.status === 'acknowledged') {
      return res.status(400).json({ error: 'Alert already acknowledged' });
    }

    alert.status = 'acknowledged';
    alert.acknowledgedBy = req.user.username;

    console.log(`[API] Alert acknowledged: ${alert.id} by ${req.user.username}`);
    res.json({ success: true, alert });
  }
);

// ---- Users Route (Admin only) ----

app.get('/api/users', authMiddleware, requireRole('admin'), (req, res) => {
  const safeUsers = users.map(({ username, role }) => ({ username, role }));
  res.json(safeUsers);
});

// ---- Start Server ----

async function main() {
  await startBroker();
  startSimulator();

  app.listen(3001, () => {
    console.log('[API Server] Running on http://localhost:3001');
    console.log('[SolarView EMS] All services started successfully');
    console.log('  → API:       http://localhost:3001');
    console.log('  → MQTT TCP:  mqtt://localhost:1883');
    console.log('  → MQTT WS:   ws://localhost:9884');
    console.log('  → Client:    http://localhost:3000 (start Vite separately or use npm start)');
  });
}

main().catch(console.error);

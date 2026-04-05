// ============================================================
// SolarView EMS — Command Processing Service
// ============================================================
// This is a separate service that:
//   1. Subscribes to commands/{siteId}/{deviceId} topics
//   2. Processes the command (simulates device interaction)
//   3. Publishes an acknowledgment to commands/{siteId}/{deviceId}/ack
//
// In a real system, this would be a separate microservice
// running on an edge gateway or cloud backend.

import mqtt from 'mqtt';

const BROKER_URL = 'mqtt://localhost:1883';
const COMMAND_TOPIC = 'commands/+/+';

let client;
let retryCount = 0;
const MAX_RETRIES = 30;

function connect() {
  console.log('[Command Service] Connecting to MQTT broker...');

  client = mqtt.connect(BROKER_URL, {
    clientId: 'solarview-command-service',
    reconnectPeriod: 2000,
  });

  client.on('connect', () => {
    console.log('[Command Service] Connected to MQTT broker');
    retryCount = 0;

    // Subscribe to all command topics
    client.subscribe(COMMAND_TOPIC, { qos: 0 }, (err) => {
      if (err) {
        console.error('[Command Service] Subscribe error:', err.message);
      } else {
        console.log('[Command Service] Subscribed to commands/+/+');
        console.log('[Command Service] Ready to process commands');
      }
    });
  });

  client.on('message', (topic, message) => {
    try {
      const payload = JSON.parse(message.toString());
      handleCommand(topic, payload);
    } catch (err) {
      console.error('[Command Service] Invalid message:', err.message);
    }
  });

  client.on('error', (err) => {
    retryCount++;
    if (retryCount <= MAX_RETRIES) {
      console.log(`[Command Service] Waiting for broker... (attempt ${retryCount}/${MAX_RETRIES})`);
    } else {
      console.error('[Command Service] Max retries reached. Exiting.');
      process.exit(1);
    }
  });

  client.on('close', () => {
    if (retryCount > 0 && retryCount <= MAX_RETRIES) {
      // Silently retry during startup
    }
  });
}

function handleCommand(topic, payload) {
  // Parse topic: commands/{siteId}/{deviceId}
  const parts = topic.split('/');
  if (parts.length !== 3 || parts[0] !== 'commands') {
    console.warn('[Command Service] Unexpected topic format:', topic);
    return;
  }

  const siteId = parts[1];
  const deviceId = parts[2];
  const { action, timestamp } = payload;

  console.log(`[Command Service] Received: ${action} → ${deviceId} @ ${siteId}`);

  // Simulate processing delay (500ms - 2000ms)
  const processingTime = 500 + Math.random() * 1500;

  setTimeout(() => {
    // Simulate occasional rejection (~10% chance)
    const isRejected = Math.random() < 0.1;

    const ackPayload = {
      status: isRejected ? 'rejected' : 'accepted',
      reason: isRejected
        ? 'Device is currently in maintenance mode and cannot accept commands'
        : `Command '${action}' executed successfully`,
      deviceId,
      action,
      timestamp: new Date().toISOString(),
    };

    const ackTopic = `commands/${siteId}/${deviceId}/ack`;
    client.publish(ackTopic, JSON.stringify(ackPayload), { qos: 0 });

    console.log(
      `[Command Service] Ack: ${ackPayload.status} — ${action} → ${deviceId} (${Math.round(processingTime)}ms)`
    );
  }, processingTime);
}

// Start the service
connect();

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('[Command Service] Shutting down...');
  if (client) client.end();
  process.exit(0);
});

// ============================================================
// SolarView EMS — MQTT Broker (Aedes) + WebSocket support
// ============================================================

import Aedes from 'aedes';
import { createServer as createTcpServer } from 'net';
import { createServer as createHttpServer } from 'http';
import ws from 'websocket-stream';

const aedes = new Aedes();

// TCP MQTT broker on port 1883
const tcpServer = createTcpServer(aedes.handle);

// WebSocket MQTT broker on port 9884 (for browser clients)
const httpServer = createHttpServer();
ws.createServer({ server: httpServer }, aedes.handle);

export function startBroker() {
  return new Promise((resolve, reject) => {
    tcpServer.on('error', reject);
    httpServer.on('error', reject);

    tcpServer.listen(1883, () => {
      console.log('[MQTT Broker] TCP listening on port 1883');

      httpServer.listen(9884, () => {
        console.log('[MQTT Broker] WebSocket listening on port 9884');
        resolve();
      });
    });
  });
}

export function getAedes() {
  return aedes;
}

export function publish(topic, payload) {
  aedes.publish(
    {
      topic,
      payload: Buffer.from(JSON.stringify(payload)),
      qos: 0,
      retain: false,
    },
    () => {}
  );
}

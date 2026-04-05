# SolarView EMS — Take-Home Assessment Application

A simplified Energy Management System (EMS) for monitoring and controlling utility-scale solar and battery storage sites. This application is provided as the test target for the Senior QA Engineer take-home assessment.

## Quick Start

```bash
npm install
npm start
```

This starts three services concurrently:

| Service | URL | Description |
|---------|-----|-------------|
| **Client** | http://localhost:3000 | React web application |
| **API Server** | http://localhost:3001 | Express REST API |
| **MQTT Broker (TCP)** | mqtt://localhost:1883 | For programmatic MQTT clients in tests |
| **MQTT Broker (WS)** | ws://localhost:9884 | For browser-based MQTT connections |

## Login Credentials

| Role | Username | Password | Permissions |
|------|----------|----------|-------------|
| Admin | `admin` | `admin123` | Full access: all sites, device controls, user management, alert acknowledgment |
| Operator | `operator` | `oper123` | View assigned sites, device controls, alert acknowledgment |
| Viewer | `viewer` | `view123` | View-only: dashboards and alerts, no controls |

## Architecture

```
┌─────────────┐     REST API      ┌──────────────┐
│  React App  │ ◄───────────────► │ Express API  │
│  (Vite)     │                   │  Server      │
│  :3000      │     WebSocket     │  :3001       │
│             │ ◄──── MQTT ─────► │              │
└─────────────┘     (:9884)       └──────┬───────┘
                                         │
                                    MQTT Broker
                                    (Aedes :1883)
                                         │
                                  ┌──────┴───────┐
                                  │   Command    │
                                  │   Service    │
                                  │  (separate   │
                                  │   process)   │
                                  └──────────────┘
```

### Services

1. **Express API Server** (`server/index.js`) — REST endpoints for auth, sites, devices, alerts, and users. Also hosts the Aedes MQTT broker and runs the telemetry simulator.

2. **Command Service** (`server/command-service.js`) — A separate Node.js process that subscribes to `commands/{siteId}/{deviceId}` MQTT topics, simulates device command processing (with a realistic 0.5–2s delay), and publishes acknowledgments to `commands/{siteId}/{deviceId}/ack`.

3. **React Client** (`src/`) — Vite-powered React app that connects to both the REST API (for data fetching and mutations) and the MQTT broker via WebSocket (for real-time telemetry and alert updates).

## MQTT Topics

| Topic | Direction | Payload |
|-------|-----------|---------|
| `sites/{siteId}/telemetry` | Broker → Client | `{ siteId, powerOutput, batterySOC, status, timestamp }` |
| `commands/{siteId}/{deviceId}` | API → Broker | `{ action, timestamp, userId }` |
| `commands/{siteId}/{deviceId}/ack` | Command Service → Client | `{ status, reason, deviceId, action, timestamp }` |
| `alerts/{siteId}` | Broker → Client | `{ id, siteId, severity, message, timestamp }` |

## API Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/auth/login` | No | Login with username/password, returns JWT |
| GET | `/api/sites` | Yes | List all sites with current telemetry |
| GET | `/api/sites/:id` | Yes | Site detail with devices |
| POST | `/api/sites/:siteId/devices/:deviceId/command` | Operator/Admin | Send device command |
| GET | `/api/alerts` | Yes | List all alerts (optional `?siteId=` filter) |
| POST | `/api/alerts/:id/acknowledge` | Operator/Admin | Acknowledge an alert |
| GET | `/api/users` | Admin | List all users |

## Data

All data is in-memory (no database). The telemetry simulator generates:
- **Telemetry**: Random fluctuations in power output and battery SOC every 5 seconds
- **Alerts**: Random alerts generated every ~30 seconds with varying severity

Restarting the server resets all data to initial state.

## Tech Stack

- **Frontend**: React 18, React Router, Vite
- **Backend**: Node.js, Express
- **MQTT**: Aedes (broker), mqtt.js (client)
- **Auth**: JWT (jsonwebtoken)

## Troubleshooting

- **Port conflicts**: If ports 3000, 3001, 1883, or 9884 are in use, stop the conflicting processes first.
- **Command service connection**: The command service retries connecting to the MQTT broker for up to 60 seconds. If the server hasn't started yet, it will auto-connect once available.
- **MQTT in tests**: Connect your test MQTT client to `mqtt://localhost:1883` (TCP) — not the WebSocket port.

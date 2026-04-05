# SolarView EMS QA Workspace — Full Documentation

This guide is written for someone who is new to this project, new to Playwright, and possibly new to Node.js. Everything is explained from the ground up.

---

## 1. What is the SolarView EMS application?

SolarView EMS is a simulated **Energy Management System** — the kind of software used to monitor and control large solar + battery installations.

It has three layers that all run at the same time:

```
┌─────────────────────────────────────────────────────┐
│  React Frontend  (Vite dev server → port 3000)       │
│  What users see: dashboard, site cards, alert panel   │
├─────────────────────────────────────────────────────┤
│  Express API Server  (Node.js → port 3001)           │
│  REST endpoints: /api/auth/login, /api/sites, etc.   │
├─────────────────────────────────────────────────────┤
│  MQTT Broker  (Aedes → TCP port 1883, WS port 9884)  │
│  Real-time messages: telemetry, commands, alerts      │
└─────────────────────────────────────────────────────┘
```

**React Frontend** — The browser UI. When you visit `http://localhost:3000` you see a login page. After logging in you see a dashboard with three solar sites.

**Express API Server** — A Node.js backend. The React app calls it for data (`GET /api/sites`) and actions (`POST /api/auth/login`, `POST /api/.../command`). Listens on port 3001.

**MQTT Broker** — A message bus for real-time data. Instead of polling the API every second, the frontend subscribes to MQTT topics and receives push updates. The `telemetry-sim.js` simulator publishes power/battery readings every 5 seconds.

All three start together when you run `npm start` (using a tool called `concurrently`).

---

## 2. What is Playwright?

Playwright is a **browser automation tool**. It launches a real Chrome browser, programmatically clicks buttons, fills forms, and checks what the page shows — just like a human tester would, but automated and repeatable.

The tests are written in TypeScript (a JavaScript superset) and live in `workspace/qa-framework/tests/*.spec.ts`.

---

## 3. What is MQTT?

MQTT is a lightweight **publish/subscribe messaging protocol** designed for IoT and real-time applications.

- **Publisher** sends a message to a **topic** (e.g. `sites/site-1/telemetry`)
- **Subscribers** who signed up for that topic receive the message instantly
- No polling needed — messages arrive as soon as they're published

In SolarView EMS:
- The telemetry simulator publishes power/battery readings every 5 s
- The React frontend subscribes via WebSocket (port 9884)
- The test code subscribes via TCP (port 1883) — same broker, different transport

---

## 4. Ports explained

| Port | Protocol | What uses it |
|---|---|---|
| `3000` | HTTP | React UI (Vite dev server) — open this in your browser |
| `3001` | HTTP | Express REST API — the React app talks to this |
| `1883` | TCP | MQTT broker — test clients connect here |
| `9884` | WebSocket | MQTT broker — the browser connects here |

The tests only need ports **3000** and **1883** to be open.
`python estorage.py status` checks both.

---

## 5. The PID file (`.app.pid`)

**PID** stands for **Process ID** — every running program on your computer gets a unique number from the operating system.

When you run `python estorage.py start`, the script:
1. Launches `npm start` as a **background process** (it doesn't block your terminal)
2. Writes the process's PID number into a file called `.app.pid`

Later, when you run `python estorage.py stop`, the script:
1. Reads the PID number from `.app.pid`
2. Sends a "please shut down" signal (SIGTERM) to that process and all its children
3. Deletes `.app.pid`

**What if `.app.pid` exists but the app crashed?**
The file can become "stale" if the app died without cleanup (e.g. you killed the terminal). In that case, `status` will show "dead (stale PID file)" and you can delete it manually:
```bash
rm .app.pid
```

---

## 6. The log file (`.app.log`)

All console output from the running app (including errors) is written to `.app.log`.

```bash
tail -f .app.log        # watch in real time (Ctrl+C to stop)
cat .app.log            # show everything at once
```

When the app starts successfully you'll see lines like:
```
[server] Server running on port 3001
[client] Local:   http://localhost:3000/
[commands] Command service connected to MQTT broker
```

If the app fails to start, the error will be in `.app.log`.

---

## 7. Every command explained

### `python estorage.py install`
Run this **once** after cloning the repo, or any time you add new npm packages.

What it does:
1. `npm install` in `workspace/solarview-ems/` — downloads Express, aedes (MQTT broker), React, Vite, etc.
2. `npm install` in `workspace/qa-framework/` — downloads `@playwright/test` and the `mqtt` client library
3. `npx playwright install` — downloads the Chromium browser binary into a local cache

---

### `python estorage.py start`
Starts the SolarView EMS app in the **background**.

- The app runs silently (output goes to `.app.log`, not your terminal)
- Your terminal prompt comes back immediately
- The PID is saved to `.app.pid`
- Visit `http://localhost:3000` to confirm it's running

If you call `start` when the app is already running, it will say "App already running" and do nothing.

---

### `python estorage.py stop`
Kills the background app.

- Reads the PID from `.app.pid`
- Sends SIGTERM (polite "please stop") to the entire process group — this stops the main process AND all child processes (the Express server, command service, and Vite dev server that `concurrently` launched)
- If the process doesn't stop within 4 seconds, sends SIGKILL (force kill)
- Deletes `.app.pid`

---

### `python estorage.py status`
Shows the current state without changing anything.

Example output:
```
PID 12345: running
  port 3000 (HTTP / React + API): OPEN
  port 1883 (MQTT broker): OPEN
```

---

### `python estorage.py test`
Runs the Playwright test suite.

- The app must already be running (`start` first, or use `all`)
- Playwright launches Chrome headlessly (invisible), runs all tests, then closes
- Results appear in the terminal and an HTML report is saved to `workspace/qa-framework/playwright-report/`

Options:
- `--list` → print all tests with numeric IDs, then exit (no browser opens)
- `--id N` → run only test #N (from `--list` output)
- `--name TEXT` → run test(s) whose title contains TEXT (case-insensitive)
- `--all` → run every test (this is the default when no flags are given)
- `--mode headless|ui` → browser mode (default: `headless`); use `ui` to watch
- `--headed` → alias for `--mode ui`

---

### `python estorage.py report`
Opens the HTML test report from the last `test` run.

The report is at `workspace/qa-framework/playwright-report/index.html` and shows:
- Every test: pass / fail / skipped
- For failed tests: screenshots, error messages, and execution traces
- Timeline of each test step

Options:
- `--id N` → show pass/fail result for test #N in the terminal (no browser opens); displays status, duration, and error details if failed

---

### `python estorage.py all`
Shortcut for `start` + wait-for-ready + `test` in one command. Supports all the same flags as `test` (`--list`, `--id N`, `--name TEXT`, `--all`, `--mode`, `--headed`).

---

## 8. Every test file explained

All test files live in `workspace/qa-framework/tests/`.

### `auth.spec.ts` — Login Flow (2 consolidated tests)
Tests the login page for all three user roles. Each test exercises multiple scenarios internally using parameterized data from `helpers.ts`.

**Test 1 — "valid login — all roles reach dashboard, session is in-memory, logout works"**
Loops over all 3 roles (admin, operator, viewer), verifying: successful login, correct role badge, page-reload clears session, logout redirects to login page.

**Test 2 — "invalid and empty credentials show appropriate errors"**
Loops over invalid credentials (wrong password, unknown username), verifying error messages and that the page stays on `/login`. Also checks empty form submission is blocked by HTML validation.

**Why this matters:** Authentication is the entry point to everything. If login is broken, no other feature works.

---

### `rbac.spec.ts` — Role-Based Access Control (4 tests: 3 parameterized + 1 standalone)
Tests that each role can only see and do what they're allowed to. Uses shared helpers from `helpers.ts`.

**Roles:**
- `admin` — full access: device controls, user management, alert acknowledgement
- `operator` — device controls + alert acknowledgement; no user management
- `viewer` — read only; no device controls, no user management, no acknowledgement

**Tests 1–3 — Parameterized per role (viewer, operator, admin)**
Each test checks: command control visibility on site detail, nav-bar "Users" link visibility, and `/users` route access/redirect behavior — all in one consolidated flow per role.

**Test 4 — "admin user table shows all 3 registered users"**
Verifies the admin users page displays all registered users.

**Why this matters:** In energy management, an unauthorized "stop" command to a 5 MW inverter is a real-world incident. RBAC must be enforced.

---

### `dashboard.spec.ts` — Site Dashboard Data (3 consolidated tests)
Tests that the main dashboard renders correctly and updates in real time. Uses shared helpers from `helpers.ts`.

**Test 1 — "dashboard renders all sites with correct fields and data"**
Verifies all 3 site cards appear with correct fields (name, location, status, power, battery) and that Site-1 shows "Riverside Solar Farm".

**Test 2 — "site detail navigation: drill-down, telemetry panel, back link"**
Clicks a site card, checks the detail page shows telemetry panel (power, battery, capacity), and verifies the "Back to Dashboard" link works.

**Test 3 — "MQTT telemetry publish updates site detail power display"**
Publishes a new MQTT telemetry message and verifies the power value updates in the UI in real time.

**Why this matters:** The dashboard is what operators look at all day. Wrong data or a broken real-time update means wrong operational decisions.

---

### `device-command.spec.ts` — Device Command Lifecycle (3 consolidated tests)
Tests the full flow from clicking a button to the command arriving via MQTT and the UI updating. Uses shared MQTT helpers from `helpers.ts`.

**The flow:**
1. Admin clicks "Stop" on Inverter A
2. React calls `POST /api/sites/site-1/devices/inv-101/command`
3. Express API publishes `{ action: 'stop', timestamp }` to MQTT topic `commands/site-1/inv-101`
4. The Command Service picks it up, processes it, publishes an acknowledgment to `commands/site-1/inv-101/ack`
5. The browser receives the ack and updates the device state in the UI

**Test 1 — "stop command on inv-101: device grid visible, state verified, MQTT message validated — BUG-001"**
Verifies device grid visibility, initial "running" state, sends Stop command, validates MQTT payload (exposes **BUG-001**: missing `userId`).

**Test 2 — "command ack from broker updates device state in UI"**
Subscribes to the ack topic, sends a command, waits for the ack, and verifies the UI updates the device state.

**Test 3 — "API rejects invalid device action with 400"**
Sends an invalid action (like "explode") via the REST API and verifies HTTP 400 response.

---

### `alerts.spec.ts` — Alert Handling (8 tests: 6 standalone + 2 parameterized)
Tests the alert panel: display, sorting, acknowledgement, and real-time delivery. Uses shared helpers from `helpers.ts`.

**Pre-seeded alerts:**
- `alert-1`: warning, site-1
- `alert-2`: critical, site-2
- `alert-3`: info, site-3

**Test 1** — "alert panel renders with all pre-seeded alerts and critical banner"
**Test 2** — "alerts are sorted by severity: critical → warning → info"
**Test 3** — "BUG-002: within same severity, newest alert should appear first" (exposes ascending-sort bug)
**Tests 4–5** — Parameterized: "admin can acknowledge an alert" and "operator can acknowledge an alert"
**Test 6** — "BUG-003: viewer should NOT see acknowledge buttons" (exposes UI RBAC bug)
**Test 7** — "API returns 400 when acknowledging already-acknowledged alert"
**Test 8** — "new MQTT alert published to broker appears in the dashboard UI"

---

### `mqtt.spec.ts` — MQTT Integration (3 consolidated tests)
Tests the MQTT message layer directly, without a browser UI. Uses shared MQTT helpers from `helpers.ts`.

**Test 1 — "telemetry publishes valid payloads for all 3 sites"**
Subscribes to `sites/+/telemetry`, collects messages for all 3 site IDs, validates schema (siteId, powerOutput, batterySOC, status, timestamp) and value bounds.

**Test 2 — "command flow: POST publishes MQTT message and ack is received — BUG-001"**
Sends a command via the API, verifies the MQTT message on the command topic (exposes **BUG-001**: missing `userId`), then waits for the ack on the `/ack` topic.

**Test 3 — "multiple MQTT clients can connect and subscribe simultaneously"**
Connects two independent MQTT clients and verifies both can subscribe and receive messages concurrently.

---

## 9. Known failing tests (intentional)

Three tests are designed to **fail** against the current code. This is intentional — failing tests are the evidence of bugs.

| Test name | Bug | File |
|---|---|---|
| "stop command publishes MQTT message — reveals BUG-001 missing userId" | `userId` field is commented out in `server/index.js` | `device-command.spec.ts` |
| "POST command endpoint publishes to commands MQTT topic" (userId assertion) | Same as above | `mqtt.spec.ts` |
| "BUG-002: within same severity, newest alert should appear first" | Alert sort is ascending in `AlertPanel.jsx` | `alerts.spec.ts` |
| "BUG-003: viewer should NOT see acknowledge buttons" | Ack button shown to all roles in `AlertPanel.jsx` | `alerts.spec.ts` |

See `BUGS.md` for full details on each bug.

---

## 10. Troubleshooting

### "App won't start"
```bash
tail -20 .app.log      # read the last 20 lines of the app log
```
Common causes: missing `node_modules` (run `install`), port already in use.

### "Tests time out waiting for the app"
The app takes 3–5 seconds to fully start. If you run `test` immediately after `start`, the first test may time out. Wait a few seconds, or use `status` to confirm ports are open before testing.

### "Port already in use"
```bash
python estorage.py stop     # stop any previously managed instance
# If that doesn't work, find what's using the port:
# On Linux/Mac:  lsof -i :3000
# On Windows:    netstat -ano | findstr :3000
```

### "PID file exists but app is not running"
```bash
python estorage.py status   # will show "dead (stale PID file)"
rm .app.pid                 # remove the stale file
python estorage.py start    # start fresh
```

### "A test fails unexpectedly"
```bash
python estorage.py test --name <keyword> --mode ui  # watch the browser
python estorage.py report                            # open the HTML report with screenshots
python estorage.py report --id 5                     # or check a single test in the terminal
tail -f .app.log                                     # watch the app's output at the same time
```

### "node_modules not found / npm command fails"
```bash
python estorage.py install   # re-run the install step
```

# SolarView EMS — QA Framework

Playwright + TypeScript automated tests for the SolarView EMS take-home assessment.

---

## What is Playwright?

Playwright is a **browser automation tool**. It launches a real Chrome browser, fills in forms, clicks buttons, and checks what the page shows — exactly like a human tester, but automated. Tests are written in TypeScript (`.spec.ts` files).

---

## What are spec files?

Each `.spec.ts` file covers **one feature area** of the app. A "spec" (specification) file contains multiple `test(...)` blocks, each testing one specific behaviour.

```
tests/
├── helpers.ts             ← shared login + MQTT utilities (used by all specs)
├── auth.spec.ts           ← 2 consolidated tests for the login page
├── rbac.spec.ts           ← 4 tests for role-based access control (3 parameterized + 1)
├── dashboard.spec.ts      ← 3 consolidated tests for the site dashboard
├── device-command.spec.ts ← 3 consolidated tests for the command → MQTT → ack → UI flow
├── alerts.spec.ts         ← 8 tests for alerts display and acknowledgement
└── mqtt.spec.ts           ← 3 consolidated tests for the MQTT message layer (no browser)
```

---

## Prerequisites

- Node.js 18 or later
- Python 3 (for `estorage.py` — the easiest way to run everything)
- The SolarView EMS app must be running before tests start

---

## Recommended: use estorage.py

The simplest way to run everything is from the repo root:

```bash
# One-time setup
python estorage.py install

# Start the app, then run all tests
python estorage.py all

# Or step by step:
python estorage.py start
python estorage.py test
python estorage.py stop
```

See the root `README.md` for the full command reference.

---

## Manual setup (if not using estorage.py)

```bash
# 1. Install dependencies for the test project
cd workspace/qa-framework
npm install

# 2. Download the Playwright Chromium browser
npx playwright install chromium

# 3. Start the app (in a separate terminal)
cd workspace/solarview-ems
npm install
npm start

# 4. Run tests (back in qa-framework)
npm test
```

The app must be running on these addresses before you run tests:

| Service | Address |
|---|---|
| React UI + Express API | http://localhost:3000 |
| Express API (direct) | http://localhost:3001 |
| MQTT broker (TCP) | mqtt://localhost:1883 |
| MQTT broker (WebSocket) | ws://localhost:9884 |

---

## Running tests

```bash
# Run all tests
npm test

# Run one spec file
npx playwright test tests/auth.spec.ts

# Or via estorage.py (easier — recommended)
python estorage.py test                  # run all 23 tests
python estorage.py test --list           # list all tests with IDs
python estorage.py test --id 5           # run test #5 by ID
python estorage.py test --name login     # run tests matching "login"
python estorage.py test --mode ui        # watch the browser window
python estorage.py test --headed         # alias for --mode ui

# Open interactive UI mode (step through tests visually)
npx playwright test --ui
```

### What does `--mode ui` / `--headed` do?
By default Playwright runs Chrome invisibly (headless). With `--mode ui` (or `--headed`), a browser window opens so you can watch exactly what the test is doing — which page it navigates to, what it clicks, what text it reads. Useful when a test is failing and you want to see why.

---

## Viewing the test report

```bash
npm run report
# or
python estorage.py report
```

This opens `playwright-report/index.html` in your browser. The report shows:
- Every test: pass / fail / skipped
- For each failure: error message, screenshot, and a full execution trace
- How long each test took

---

## Test files in detail

### `auth.spec.ts` — Login Flow (2 consolidated tests)
**App feature:** The `/login` page

**Test 1 — "valid login":** Loops over all 3 roles, checking successful login, role badge, session-in-memory (reload clears it), and logout.
**Test 2 — "invalid and empty credentials":** Loops over bad credentials, checking error messages. Also tests empty form HTML validation.

---

### `rbac.spec.ts` — Role-Based Access Control (4 tests)
**App feature:** What each role can see and do

**Tests 1–3 (parameterized per role):** Each test checks command-control visibility, nav "Users" link, and `/users` route access for viewer/operator/admin.
**Test 4:** Admin user table shows all 3 registered users.

---

### `dashboard.spec.ts` — Site Dashboard (3 consolidated tests)
**App feature:** The main dashboard showing all 3 solar sites

**Test 1:** All 3 site cards render with correct fields and data.
**Test 2:** Site detail navigation — drill-down, telemetry panel, back link.
**Test 3:** MQTT telemetry publish updates power display in real time.

---

### `device-command.spec.ts` — Device Command Lifecycle (3 consolidated tests)
**App feature:** Sending commands to inverters and batteries

**Test 1:** Stop command on inv-101 — device grid visible, state verified, MQTT message validated (**BUG-001**: missing userId).
**Test 2:** Command ack from broker updates device state in UI.
**Test 3:** API rejects invalid device action with 400.

---

### `alerts.spec.ts` — Alert Handling (8 tests)
**App feature:** The alert panel on the dashboard

**Tests 1–3:** Alert panel rendering, severity sort, **BUG-002** (ascending sort within same severity).
**Tests 4–5 (parameterized):** Admin and operator can acknowledge alerts.
**Test 6:** **BUG-003** — viewer sees acknowledge button (should not).
**Test 7:** API returns 400 on double-acknowledge.
**Test 8:** New MQTT alert appears in UI in real time.

---

### `mqtt.spec.ts` — MQTT Integration (3 consolidated tests)
**What this is:** Direct MQTT client tests — no browser. Tests the message transport layer independently.

**Test 1:** Telemetry publishes valid payloads for all 3 sites (schema + value-bound validation).
**Test 2:** Command flow — POST publishes MQTT message and ack is received (**BUG-001**).
**Test 3:** Multiple MQTT clients can connect and subscribe simultaneously.

---

## Known failing tests (intentional — bug documentation)

These tests **fail by design** to document intentional bugs in the app. A failing test is the evidence.

| Test | Bug | Where |
|---|---|---|
| "reveals BUG-001 missing userId" | `userId` commented out in `server/index.js` | `device-command.spec.ts`, `mqtt.spec.ts` |
| "BUG-002: ascending sort is a bug" | Alert sort ascending in `AlertPanel.jsx` | `alerts.spec.ts` |
| "BUG-003: viewer should NOT see acknowledge buttons" | Ack button shown to all roles in `AlertPanel.jsx` | `alerts.spec.ts` |

See `../../BUGS.md` for the full details of each bug.

---

## What to do when a test fails

1. **Read the error message** in the terminal — Playwright tells you exactly which assertion failed and what the actual vs. expected values were.

2. **Open the HTML report** (`npm run report` or `python estorage.py report`) — it has screenshots and step-by-step traces.

3. **Re-run with `--headed`** (or `--mode ui` via estorage.py) to watch the browser:
   ```bash
   npx playwright test tests/auth.spec.ts --headed
   # or via estorage.py:
   python estorage.py test --name auth --mode ui
   ```

4. **Check the app log** — the test might be failing because the app itself threw an error:
   ```bash
   tail -f .app.log
   ```

5. **Check port status** — if the app isn't running, all tests will time out:
   ```bash
   python estorage.py status
   ```

---

## Configuration

`playwright.config.ts`:
- **Base URL**: `http://localhost:3000` (override with `BASE_URL` environment variable)
- **Timeout**: 60 s per test
- **Expect timeout**: 10 s per assertion
- **Retries**: 1 (flaky MQTT timing tests get a second chance)
- **Parallel**: disabled (tests share in-memory server state)
- **Reporter**: HTML (saved to `playwright-report/`) + list (printed in terminal)
- **Trace**: captured on first retry (visible in the HTML report)

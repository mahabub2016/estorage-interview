# Test Strategy Document
## SolarView EMS — Senior QA Engineer Assessment

**Prepared by:** Mahabub  
**Date:** April 2026  
**Application:** SolarView EMS (React + Node.js/Express + MQTT/Aedes)  
**Framework:** Playwright + TypeScript

---

## 1. Scope and Approach

### What is Being Tested
SolarView EMS is a simplified Energy Management System for monitoring and controlling utility-scale solar and battery storage sites. The test scope covers:

- **Authentication** — login/logout for all roles
- **Role-Based Access Control (RBAC)** — UI and API enforcement per role
- **Site Dashboard** — site list rendering and real-time telemetry display
- **Device Command Lifecycle** — end-to-end command send → MQTT → ack → UI update
- **Alert Handling** — alert display, severity sort, acknowledgment workflow, real-time delivery

### Test Approach: Risk-Based, Functional Focus

Given the 4–6 hour constraint, I prioritized tests by:

1. **Business impact** — features where failure causes real-world harm (device commands, authentication)
2. **Technical complexity** — MQTT integration is non-standard and most likely to have regressions
3. **RBAC correctness** — security boundaries must be enforced in both UI and API layers
4. **Data correctness** — telemetry values drive operational decisions; wrong data = wrong actions

I explicitly **did not** pursue:
- Visual regression / screenshot comparison (not requested)
- 100% line coverage (quality over quantity)
- Performance or load testing (out of scope for this assessment)

### Test Pyramid Position
```
         ┌───────────────┐
         │  E2E / UI     │  ← Playwright (primary — 5 spec files)
         │   Tests       │
         ├───────────────┤
         │  API / MQTT   │  ← Direct API + MQTT client tests (in mqtt.spec.ts)
         │  Integration  │
         └───────────────┘
          (No unit tests — outside scope of this assessment)
```

---

## 2. Coverage Plan

| # | Scenario | Priority | Test File | Test Count | MQTT? |
|---|----------|----------|-----------|------------|-------|
| 1 | Login flow | High | auth.spec.ts | 2 | No |
| 2 | Role-based access | High | rbac.spec.ts | 4 | No |
| 3 | Site dashboard data | High | dashboard.spec.ts | 3 | Yes |
| 4 | Device command lifecycle | High | device-command.spec.ts | 3 | Yes |
| 5 | Alert handling | Medium | alerts.spec.ts | 8 | Yes |
| — | MQTT integration | High | mqtt.spec.ts | 3 | Yes |
| **Total** | | | **6 files** | **23 tests** | |

> **Note:** Tests were consolidated from 43 individual tests to 23 using parameterized loops and a shared `helpers.ts` module. Coverage is equivalent — each test exercises multiple scenarios internally.

### Coverage Rationale

**Scenario 1 (Login)** is High priority because broken auth blocks all other features. Testing all 3 roles ensures RBAC tokens are correctly issued at login time.

**Scenario 2 (RBAC)** is High priority because in energy management, an unauthorized user sending a "stop" command to a 5 MW inverter has real consequences. We test both UI-layer and API-layer enforcement.

**Scenario 3 (Dashboard)** is High priority because it is the primary view for 90% of user sessions. The MQTT refresh test validates the real-time data pipeline.

**Scenario 4 (Device Commands)** is High priority because it tests the entire MQTT command lifecycle — the most technically complex and safety-critical feature. It also exposes BUG-001.

**Scenario 5 (Alerts)** is Medium-High priority. Alert handling is important but less safety-critical than device commands. It exposes BUG-002 and BUG-003.

---

## 3. MQTT Validation Strategy

### Why MQTT Needs First-Class Test Coverage
MQTT is not an incidental feature — it is the **primary real-time communication channel** for SolarView EMS. REST handles requests, but MQTT handles:
- Live telemetry (every 5 seconds)
- Device command dispatch (command → broker → command service)
- Command acknowledgment (command service → broker → UI)
- Alert notifications (simulator → broker → UI)

A broken MQTT pipeline means the UI shows stale data. In an energy management context, stale data leads to incorrect decisions.

### MQTT Testing Architecture
```
[Playwright Test]            [Aedes Broker]         [React UI in Browser]
      │                           │                          │
      │  connect (TCP :1883)      │                          │  connect (WS :9884)
      │──────────────────────────►│◄─────────────────────────│
      │                           │                          │
      │  subscribe topic/+/x      │  subscribe sites/+/telemetry
      │  waitForMessage()         │                          │
      │                           │                          │
      │                           │ ← publish (telemetry-sim)│
      │◄── message received ──────│──────────────────────────►│
      │  assert payload schema    │                  UI updates│
```

### Test Client Configuration
- Connection: `mqtt://localhost:1883` (TCP — not the WebSocket port)
- Library: `mqtt` npm package (v5, same as used by the app itself)
- Client ID: unique per test (`qa-{purpose}-{timestamp}`) to avoid conflicts
- QoS: 0 (fire and forget, consistent with the application's QoS level)

### MQTT Payload Validation Approach
For each topic, we validate:
1. **Schema completeness** — all required fields are present
2. **Type correctness** — numbers are numbers, strings are strings, dates parse as ISO 8601
3. **Value bounds** — battery SOC is 0–100, power output is ≥ 0
4. **Protocol correctness** — message arrives on the expected topic pattern

### Timing Strategy
- Telemetry arrives every 5s → timeout of 15s (3× the interval)
- Command ack arrives in 0.5–2s → timeout of 8s (4× the max)
- MQTT connection → timeout of 5s (broker is local, should be fast)
- All MQTT clients are disconnected (`client.end()`) after each test

---

## 4. Risk Areas

### HIGH Risk

**RBAC bypass (UI layer)**
- The API correctly enforces roles (JWT + `requireRole` middleware)
- The UI has role-conditional rendering in components
- Risk: UI role checks can be bypassed by manually navigating to URLs or crafting API requests
- Mitigation: Test direct URL navigation for each restricted route per role

**MQTT message ordering / race conditions**
- The command → ack flow has a 0.5–2s delay and 10% rejection probability
- Tests that depend on ack must subscribe BEFORE sending the command
- Mitigation: Set up MQTT subscribers before triggering UI actions; use generous timeouts

**JWT expiry**
- JWT tokens expire after 8 hours (configured in auth.js)
- The app has no refresh token mechanism; expired tokens return 401
- Risk: Long-running test suites may encounter 401 errors mid-run
- Mitigation: Each test logs in fresh; no session reuse across tests

### MEDIUM Risk

**In-memory state reset**
- The server uses in-memory data (no database). Restarting the server resets all data.
- Alerts acknowledged in one test affect subsequent tests
- Mitigation: Tests are ordered so bug-documenting tests run before acknowledge tests where possible; `fullyParallel: false` in playwright config

**Command service startup delay**
- command-service.js retries connecting to MQTT broker for up to 60 seconds
- If tests run before the Command Service connects, command acks may not arrive
- Mitigation: Add a health-check step in CI before running tests

### LOW Risk

**Port conflicts**
- If 3000, 3001, 1883, or 9884 are in use by other processes, the app fails to start
- Mitigation: CI environments should not have conflicting services

---

## 5. Edge Cases Covered

| Edge Case | Scenario | Test |
|-----------|----------|------|
| Invalid credentials (wrong password) | Login | auth.spec.ts |
| Unknown username | Login | auth.spec.ts |
| Empty form submission | Login | auth.spec.ts |
| Direct URL navigation to restricted route | RBAC | rbac.spec.ts |
| Device in wrong state for action | Command | device-command.spec.ts |
| Invalid device action sent to API | Command | device-command.spec.ts |
| Double-acknowledge of same alert | Alerts | alerts.spec.ts |
| Viewer attempting to acknowledge | Alerts (BUG-003) | alerts.spec.ts |
| Concurrent MQTT client connections | MQTT | mqtt.spec.ts |
| MQTT payload missing required field | Command (BUG-001) | mqtt.spec.ts |

---

## 6. CI/CD Integration

### Recommended GitHub Actions Workflow

```yaml
name: QA Tests

on:
  push:
    branches: [main, develop]
  pull_request:

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Set up Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
          cache-dependency-path: |
            workspace/solarview-ems/package-lock.json
            workspace/qa-framework/package-lock.json

      - name: Install app dependencies
        working-directory: workspace/solarview-ems
        run: npm ci

      - name: Install test dependencies
        working-directory: workspace/qa-framework
        run: npm ci

      - name: Install Playwright browsers
        working-directory: workspace/qa-framework
        run: npx playwright install --with-deps chromium

      - name: Start SolarView EMS
        working-directory: workspace/solarview-ems
        run: npm start &

      - name: Wait for app to be ready
        run: |
          npx wait-on http://localhost:3000 http://localhost:3001 \
            --timeout 60000 --interval 2000

      - name: Run Playwright tests
        working-directory: workspace/qa-framework
        run: npm test

      - name: Upload test report
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: playwright-report
          path: workspace/qa-framework/playwright-report/
          retention-days: 7
```

### CI Considerations

- **Parallelism**: `fullyParallel: false` is correct because tests share in-memory server state (acknowledging an alert in one test affects others). In a real app with a database and proper isolation, tests could run in parallel.
- **Retries**: 1 retry is configured. MQTT tests can be flaky due to timing; retries catch transient failures without masking real bugs.
- **Artifacts**: Playwright HTML report uploaded on every run, including failures.
- **Port health check**: `wait-on` verifies all 4 ports (3000, 3001) before running tests. MQTT ports (1883, 9884) should also be checked in production CI.

---

## 7. Scaling the Suite

### Short-term (current state)
- 6 spec files, 23 tests (consolidated with parameterized data and shared helpers)
- All run sequentially due to shared in-memory state
- Single browser (Chromium)

### Medium-term improvements
- **Page Object Model (POM)**: Extract common interactions (login, navigate to site) into Page Objects to reduce code duplication across specs
- **Fixtures**: Use Playwright fixtures for authenticated browser contexts to avoid repeating login in every test
- **API-level state setup**: Use direct API calls to set up test data instead of navigating through the UI, reducing test fragility and runtime

### Long-term improvements (with database backend)
- **Test isolation**: Each test runs against a clean database state (transactions rolled back, or test-specific data seeded)
- **Parallel execution**: With isolated state, tests can run in parallel across multiple workers
- **Contract testing**: Add Pact-style contract tests for the API between frontend and backend
- **Performance testing**: k6 or Artillery for MQTT broker load testing (how many concurrent telemetry connections before degradation?)
- **Multi-browser**: Run auth and RBAC tests on Firefox and WebKit in addition to Chromium

---

## 8. What I Would Do With More Time

1. **Page Object Model refactor** — shared helpers (`helpers.ts`) already centralize login and MQTT utilities; a full POM (e.g. `LoginPage`, `SiteDetailPage`) would further encapsulate page interactions
2. **Playwright fixtures** — pre-authenticated browser states (one per role) to speed up test runs significantly
3. **API contract tests** — verify the REST API response schemas match what the frontend expects, using JSON Schema validation
4. **MQTT load test** — send 100 concurrent telemetry streams and verify the broker and UI keep up
5. **Accessibility testing** — add `axe-core` assertions for the most-used pages (dashboard, login)
6. **Negative MQTT tests** — publish malformed JSON to MQTT topics and verify the app handles it gracefully (no crashes)
7. **Cross-browser** — run the core auth and RBAC suite on Firefox and Safari

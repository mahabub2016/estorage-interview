# SolarView EMS — Senior QA Engineer Assessment
## Presentation Deck

**EQ-S | Digitalization and Software Technology | Canadian Solar**  
Presenter: Mahabub | April 2026

---

## SLIDE 1 — Introduction

### Senior QA Engineer Technical Assessment
**SolarView Energy Management System**

**What I built:**
- Playwright + TypeScript test automation framework
- 6 spec files, 23 consolidated tests across all 5 mandatory scenarios (with shared `helpers.ts`)
- 3 bugs identified and documented with failing tests as evidence
- Complete test strategy with CI/CD integration plan

**System under test:**
- React 18 frontend (Vite)
- Node.js + Express REST API
- Aedes MQTT broker (embedded)
- JWT-based authentication with 3 roles

---

## SLIDE 2 — System Architecture

### What I Was Testing

```
┌─────────────────────────────────────────────────────────┐
│                    React Client :3000                    │
│  Login → Dashboard → SiteDetail → UserManagement        │
│  (WebSocket MQTT via mqtt.js on :9884)                   │
└──────────────┬──────────────────────┬───────────────────┘
               │ REST API             │ MQTT WebSocket
               ▼                      ▼
┌─────────────────────┐    ┌──────────────────────────────┐
│  Express API :3001  │    │  Aedes MQTT Broker           │
│                     │───►│  TCP  :1883 (tests/services) │
│  POST /auth/login   │    │  WS   :9884 (browser)        │
│  GET  /sites        │    └──────────────┬───────────────┘
│  POST /command      │                   │
│  GET  /alerts       │    ┌──────────────▼───────────────┐
│  POST /alerts/ack   │    │  Command Service (separate    │
│  GET  /users        │    │  process) — processes cmds,  │
└─────────────────────┘    │  publishes acks              │
                           └──────────────────────────────┘
                                          │ also publishes
                           ┌──────────────▼───────────────┐
                           │  Telemetry Simulator          │
                           │  sites/+/telemetry every 5s  │
                           │  alerts/+ every ~30s          │
                           └──────────────────────────────┘
```

**Key insight:** MQTT is not just a nice-to-have — it's the primary real-time channel. Testing MQTT as a first-class concern was essential.

---

## SLIDE 3 — Test Strategy

### Risk-Based Prioritization

| Priority | Area | Rationale |
|----------|------|-----------|
| **HIGH** | Authentication | Broken auth blocks everything |
| **HIGH** | RBAC | Wrong role = unauthorized device control |
| **HIGH** | Device commands | Safety-critical in energy systems |
| **HIGH** | MQTT pipeline | Real-time data = operational correctness |
| **MEDIUM** | Alerts | Important UX, less safety-critical |
| **LOW** | Visual/layout | Not requested; would use different tool |

### What I Did NOT Build (and why)
- **Visual regression** — not requested; adds maintenance burden without clear value here
- **Unit tests** — component behavior tested through Playwright E2E; unit tests would add value later
- **100% coverage** — prioritization is more important; coverage is a trailing metric, not a goal

### Philosophy
> "10 well-architected, meaningful tests > 30 shallow ones."
> — The assessment brief. I agree.

---

## SLIDE 4 — MQTT Testing Approach

### The Challenge
MQTT is asynchronous and event-driven. Standard Playwright patterns (click → assert) don't apply directly. I had to:
1. Subscribe to topics **before** triggering actions
2. Wrap callback-based APIs in Promises for async/await compatibility
3. Set appropriate timeouts (telemetry: 15s, command ack: 8s)
4. Use TCP port (1883) for test clients, not WebSocket (9884)

### Test Client Pattern
```typescript
// Subscribe BEFORE clicking the button (critical ordering!)
const messagePromise = waitForMessage(mqttClient, 'commands/site-1/inv-101');

// Now trigger the action
await page.getByTestId('command-btn-stop').click();

// Then wait for the MQTT message
const { payload } = await messagePromise;
expect(payload.action).toBe('stop');
```

### Command Lifecycle Sequence
```
Test                  API Server           MQTT Broker       Command Service
 │                        │                    │                   │
 │ click Stop button       │                    │                   │
 │─────────────────►[POST /command]             │                   │
 │                        │──publish(commands/s1/d1)───────────────►│
 │◄─── MQTT msg received ─┤                    │◄─subscribe────────│
 │ assert action='stop'   │                    │                   │
 │ assert userId missing  │                    │  setTimeout(500ms) │
 │ (BUG-001)             │                    │                   │
 │                        │                    │◄─publish(ack)─────│
 │◄─── ack message ───────┤────────────────────┤                   │
 │ assert UI updated      │                    │                   │
```

---

## SLIDE 5 — Test Coverage Summary

### 5 Mandatory Scenarios — All Covered

| Scenario | Tests | Key Assertions |
|----------|-------|---------------|
| **1. Login Flow** | 2 | All 3 roles login; invalid creds; session; logout |
| **2. RBAC** | 4 | Viewer blocked; operator allowed; admin user mgmt |
| **3. Dashboard** | 3 | 3 sites render; telemetry panel; MQTT UI refresh |
| **4. Device Commands** | 3 | MQTT msg received; payload validated; ack → UI update |
| **5. Alert Handling** | 8 | Sort order; ack flow; viewer RBAC; MQTT real-time |
| **MQTT Integration** | 3 | Topic schema; all 3 sites; command; ack; concurrency |
| **Total** | **23** | |

> Tests were consolidated from 43 to 23 using parameterized data loops and a shared `helpers.ts` module. Coverage is equivalent — each test exercises multiple scenarios internally.

### Test Run Time Estimate
- MQTT tests: ~15–20s each (waiting for message timeouts)
- UI tests: ~5–10s each
- Total suite: ~8–12 minutes

---

## SLIDE 6 — Bugs Found

### 3 Intentional Bugs Identified and Documented

#### BUG-001 — MQTT Command Payload Missing `userId` ⚠️ Medium
- **Where:** `server/index.js` — device command handler
- **Spec says:** `{ action, timestamp, userId }`
- **Actual:** `{ action, timestamp }` — userId commented out
- **Impact:** Audit trail broken; can't trace who sent a command to a device
- **Detected by:** `mqtt.spec.ts`, `device-command.spec.ts`

#### BUG-002 — Alert Sort Order Ascending (Should Be Descending) ℹ️ Low  
- **Where:** `src/components/AlertPanel.jsx` — sort comparator
- **Spec says:** Within same severity, newest alerts first
- **Actual:** Oldest alerts displayed first
- **Impact:** Operators miss recent alerts; stale alerts shown at top
- **Detected by:** `alerts.spec.ts`

#### BUG-003 — Viewer Sees Acknowledge Button (RBAC Violation) 🔴 High
- **Where:** `src/components/AlertPanel.jsx` — button rendering
- **Spec says:** Only admin + operator can acknowledge
- **Actual:** Acknowledge button visible to viewer; API correctly returns 403 when clicked
- **Impact:** UI RBAC violation; confusing UX; principle of least privilege not applied
- **Detected by:** `alerts.spec.ts`

> All 3 bugs have **automated tests that fail**, providing living documentation of the defects.

---

## SLIDE 7 — CI/CD Recommendations

### GitHub Actions Workflow Architecture

```
PR Created / Push to Main
         │
         ▼
┌────────────────────┐
│ Install deps       │  npm ci (both app + qa-framework)
│ (cached)           │
└────────┬───────────┘
         │
         ▼
┌────────────────────┐
│ Start SolarView    │  npm start & (background)
│ EMS (background)   │
└────────┬───────────┘
         │
         ▼
┌────────────────────┐
│ Health check       │  wait-on :3000 :3001 (timeout 60s)
│ (wait for ports)   │
└────────┬───────────┘
         │
         ▼
┌────────────────────┐
│ Run Playwright     │  npx playwright test
│ Tests              │
└────────┬───────────┘
         │
    ┌────┴────┐
    │ Pass    │ Fail
    ▼         ▼
  ✅ OK   Upload HTML report artifact → notify PR
```

### Key Configuration Decisions
- `fullyParallel: false` — tests share in-memory server state; parallel runs would cause interference
- `retries: 1` — MQTT timing can be slightly flaky; 1 retry catches transient failures without hiding real bugs
- `trace: 'on-first-retry'` — trace files help debug CI failures without rerunning locally
- HTML report uploaded as artifact with 7-day retention

### Branch Protection Recommendation
Block PR merges when any non-bug-documenting test fails. The 3 bug-documenting tests should be marked as `known-failing` or run in a separate job until bugs are fixed.

---

## SLIDE 8 — What I Would Do Differently / With More Time

### With More Time

**1. Page Object Model (POM)** (~2h)
Login and MQTT helpers are now centralized in `helpers.ts`. A full POM (`LoginPage` + `SiteDetailPage`) would further encapsulate page interactions and make tests even more maintainable.

**2. Playwright Fixtures for Authentication** (~1h)
Pre-authenticated browser contexts per role (admin, operator, viewer) would save ~2–3s per test (skip the login form) and make tests more focused.

**3. API Contract Tests** (~2h)
Use JSON Schema validation on every API response to catch schema drift between frontend expectations and backend reality.

**4. MQTT Load Test** (~1h)
Use k6 or Artillery to send 50 concurrent telemetry streams and measure broker performance and UI rendering under load.

**5. Full Parallel Test Execution** (design change)
With a real database backend (PostgreSQL), each test could use a transaction that rolls back after the test — enabling full parallelism and cutting suite time from ~12min to ~2min.

### What I Would Do Differently

- Start with POM from day 1 instead of adding it later
- Implement a `waitForAppReady()` helper that checks all 4 ports before starting
- Add request/response logging for all API calls to make CI failures easier to diagnose without local reproduction

---

## Thank You

Questions welcome.


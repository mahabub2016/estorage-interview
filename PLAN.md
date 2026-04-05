# Implementation Plan — EQ-S Senior QA Engineer Assessment
## SolarView EMS Playwright Test Framework

---

## What Was Asked (PDF Summary)

The assessment (`InterviewTask/Candidate_TakeHome_SrQA.pdf`) from EQ-S / Canadian Solar requires **3 deliverables**:

| Part | Deliverable | Time Budget |
|------|-------------|-------------|
| 1 | Test Strategy Document | 1–1.5 hours |
| 2 | Playwright Test Framework (TypeScript) | 2.5–3.5 hours |
| 3 | Presentation Deck (6–10 slides) | 1 hour to prepare |

### 5 Mandatory Test Scenarios (Part 2)
All five must be automated:
1. Login flow — all roles, invalid creds, session persistence
2. Role-based access — viewer blocked, operator allowed, admin users page
3. Site dashboard data — site list, telemetry refresh, drill-down navigation
4. Device command lifecycle — send command → MQTT validate → ack → UI update
5. Alert handling — real-time delivery, severity sort, acknowledge workflow

### Additional Required Deliverables
- `BUGS.md` — document 2–3 intentional bugs found through testing
- `README.md` in the qa-framework folder — setup instructions

---

## Starting Point (What Already Existed)

Before implementation, the repository had a partial skeleton:

```
workspace/qa-framework/tests/
├── auth.spec.ts    ← PARTIAL: only admin login (1 test)
├── mqtt.spec.ts    ← PARTIAL: only telemetry topic (1 test)
└── rbac.spec.ts    ← PARTIAL: only viewer-no-controls (1 test)
```

Missing entirely: dashboard tests, device command tests, alert tests, all documentation.

---

## What Was Built

### File Structure After Implementation

```
estorage/                                  ← Repository root
├── TEST_STRATEGY.md                       ← NEW: Part 1 deliverable
├── BUGS.md                                ← NEW: Bug documentation
├── PRESENTATION.md                        ← NEW: Part 3 deliverable
├── PLAN.md                                ← NEW: This file
├── COOKBOOK.md                            ← NEW: Guide for friends/reviewers
└── workspace/
    └── qa-framework/
        ├── README.md                      ← NEW: Setup instructions
        ├── playwright.config.ts           ← unchanged
        ├── package.json                   ← unchanged
        └── tests/
            ├── helpers.ts                 ← NEW: Shared login + MQTT utilities
            ├── auth.spec.ts               ← EXPANDED: 1→2 consolidated tests
            ├── rbac.spec.ts               ← EXPANDED: 1→4 consolidated tests
            ├── mqtt.spec.ts               ← EXPANDED: 1→3 consolidated tests
            ├── dashboard.spec.ts          ← NEW: 3 consolidated tests
            ├── device-command.spec.ts     ← NEW: 3 consolidated tests
            └── alerts.spec.ts             ← NEW: 8 tests (6 standalone + 2 parameterized)
```

### Test Count Summary

| File | Before | After | Scenarios Covered |
|------|--------|-------|-------------------|
| helpers.ts | 0 | — | Shared login + MQTT utilities |
| auth.spec.ts | 1 | 2 | Scenario 1 |
| rbac.spec.ts | 1 | 4 | Scenario 2 |
| dashboard.spec.ts | 0 | 3 | Scenario 3 |
| device-command.spec.ts | 0 | 3 | Scenario 4 |
| alerts.spec.ts | 0 | 8 | Scenario 5 |
| mqtt.spec.ts | 1 | 3 | MQTT integration |
| **Total** | **3** | **23** | All 5 scenarios |

> Tests were consolidated from an initial 43 down to 23 using parameterized data loops and a shared `helpers.ts` module. Each test exercises multiple scenarios internally, so coverage is equivalent.

---

## Bugs Found and Documented

Three intentional bugs were identified through code analysis and reflected in tests:

### BUG-001 — Missing `userId` in MQTT Command Payload
- **File:** `server/index.js` (~line 88)
- **Severity:** Medium
- **Tests:** `device-command.spec.ts`, `mqtt.spec.ts`
- The `userId` field is commented out, breaking audit trail

### BUG-002 — Alert Sort Order Ascending (Should Be Descending)
- **File:** `src/components/AlertPanel.jsx`
- **Severity:** Low
- **Test:** `alerts.spec.ts`
- Within same severity, oldest alerts shown first instead of newest

### BUG-003 — Viewer Sees Acknowledge Buttons (RBAC Violation)
- **File:** `src/components/AlertPanel.jsx`
- **Severity:** High
- **Test:** `alerts.spec.ts`
- Acknowledge button renders for all roles, should only show for admin/operator

---

## Key Design Decisions

### 1. No Shared Login State Between Tests
Each test does its own login via the shared `login()` / `loginAndWaitForDashboard()` helpers in `helpers.ts`. This makes tests independent and prevents one test's state from affecting another. Trade-off: slightly slower (adds ~2s per test). Better approach at scale: Playwright fixtures with pre-authenticated storage states.

### 2. MQTT Tests Subscribe BEFORE Triggering Actions
The command flow sends MQTT messages with latency of milliseconds. If we subscribe after clicking, we might miss the message. Pattern: subscribe → trigger → wait.

### 3. `fullyParallel: false`
The in-memory server state is shared. If test A acknowledges alert-2 and test B expects it to be active, they conflict. Sequential execution is safer for this assessment app. A real app would use database transactions for isolation.

### 4. Bug Tests Intentionally Fail
Tests for BUG-001, BUG-002, BUG-003 contain assertions that FAIL against the current code. This is intentional — failing tests are the evidence of the bugs. The `BUGS.md` file explains each.

### 5. TCP Not WebSocket for MQTT Test Clients
Test code runs in Node.js. The `mqtt` npm package uses the TCP port (1883). The browser (Playwright) uses the WebSocket port (9884). Both connect to the same Aedes broker — messages published to TCP are received on WebSocket and vice versa.

---

## How to Run

```bash
# One-time setup
python estorage.py install

# Start app + run all tests
python estorage.py all

# Or step-by-step:
python estorage.py start
python estorage.py test              # run all 23 tests
python estorage.py test --list       # list tests with IDs
python estorage.py test --id 5       # run a single test by ID
python estorage.py test --name login # run tests matching "login"
python estorage.py report            # open HTML report in browser
python estorage.py report --id 5     # check a single test in terminal
python estorage.py stop
```

---

## Branch Information
 
Repository: `mahabub2016/estorage`

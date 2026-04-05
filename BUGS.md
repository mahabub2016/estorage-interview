# BUGS.md — SolarView EMS Bug Report

Bugs identified through code analysis and automated testing during the Senior QA Engineer assessment.

The application was specified to contain **2–3 intentional bugs**. All 3 have been identified and documented below.

---

## BUG-001 — MQTT Command Payload Missing `userId` Field

**Severity:** Medium  
**Type:** Data Integrity / Audit Trail  
**Status:** Active (intentional bug in assessment app)

### Location
`workspace/solarview-ems/server/index.js` — Device Command Route (~line 88)

### Description
When a device command is sent via `POST /api/sites/:siteId/devices/:deviceId/command`, the API publishes a message to the MQTT topic `commands/{siteId}/{deviceId}`. 

The README specification defines the payload schema as:
```json
{ "action": "stop", "timestamp": "2024-01-01T00:00:00.000Z", "userId": "admin" }
```

However, the actual published payload is:
```json
{ "action": "stop", "timestamp": "2024-01-01T00:00:00.000Z" }
```

The `userId` field is **missing**.

### Root Cause
In `server/index.js`, the `userId` field is explicitly commented out:
```javascript
const commandPayload = {
  action,
  timestamp: new Date().toISOString(),
  // userId: req.user.username,    // <-- intentionally omitted
};
```

The comment even flags this as a bug: `// *** BUG (intentional): userId field is MISSING from the payload ***`

### Impact
- **Audit trail is broken.** Operators and admins can send commands to inverters and battery banks, but the command log has no record of who issued it.
- In a production energy management system, this would be a compliance failure — regulators and operators need to know who commanded a 5 MW inverter to shut down.
- The Command Service ack topic also lacks userId, making forensic analysis impossible.

### Test That Detects This Bug
- `tests/device-command.spec.ts` → `"stop command publishes MQTT message — reveals BUG-001 missing userId"`
- `tests/mqtt.spec.ts` → `"POST command endpoint publishes to commands MQTT topic"`

Both tests assert `expect(payload).toHaveProperty('userId')` which **fails** because the field is absent.

### Fix
Uncomment the `userId` line in `server/index.js`:
```javascript
const commandPayload = {
  action,
  timestamp: new Date().toISOString(),
  userId: req.user.username,  // ← restore this line
};
```

---

## BUG-002 — Alert Timestamp Sort Order Is Ascending (Should Be Descending)

**Severity:** Low  
**Type:** UI / Data Display  
**Status:** Active (intentional bug in assessment app)

### Location
`workspace/solarview-ems/src/components/AlertPanel.jsx` — alert sorting logic

### Description
The `AlertPanel` component sorts alerts by severity (critical → warning → info), which is correct. However, within each severity group, alerts are sorted by **timestamp ascending** (oldest first), when they should be sorted **descending** (newest first).

In a real operations center, engineers need to see the **most recent** alert at the top of each severity group — not the oldest stale one.

### Observed vs Expected
Given two warning alerts:
- Alert A: created 2 hours ago
- Alert B: created 5 minutes ago

**Expected display order (newest first):**
1. Alert B (5 min ago) ← most recent
2. Alert A (2 hours ago)

**Actual display order (oldest first):**
1. Alert A (2 hours ago) ← stale
2. Alert B (5 min ago)

### Impact
- Operators might miss the most recent (potentially urgent) alerts
- In a severe incident, the newest critical information appears below older, resolved issues
- Poor UX in a time-sensitive operational context

### Test That Detects This Bug
`tests/alerts.spec.ts` → `"BUG-002: within same severity, newest alert should appear first (ascending sort is a bug)"`

This test publishes two alerts with different timestamps and asserts the newer one appears higher in the DOM. The assertion **fails** because the sort is ascending.

### Fix
In `AlertPanel.jsx`, change the sort comparator for timestamps within the same severity from ascending to descending:
```javascript
// Buggy (ascending):
.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))

// Fixed (descending):
.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
```

---

## BUG-003 — Acknowledge Button Visible to Viewer Role (RBAC Violation)

**Severity:** High  
**Type:** Security / Role-Based Access Control  
**Status:** Active (intentional bug in assessment app)

### Location
`workspace/solarview-ems/src/components/AlertPanel.jsx` — acknowledge button rendering logic

### Description
The `AlertPanel` component renders an "Acknowledge" button for **every** authenticated user, including the `viewer` role. According to the specification, only `admin` and `operator` roles should be able to acknowledge alerts.

The viewer role is defined as **view-only: dashboards and alerts, no controls**. Showing an action button to a viewer is:
1. A UI RBAC violation (the button should not render for viewers)
2. Confusing UX (clicking it will result in a 403 API error)
3. A potential security concern if client-side role checking is the only defense

### Observed vs Expected
**Expected (for viewer):**
- Alert rows displayed with severity, message, timestamp
- NO acknowledge button visible

**Actual (for viewer):**
- Alert rows displayed with severity, message, timestamp
- Acknowledge button IS visible
- Clicking it results in a 403 Forbidden API error (the API layer correctly enforces the role)

### Impact
- Violates the principle of least privilege in the UI layer
- Viewer gets a confusing error if they try to acknowledge
- Suggests the UI-layer role check is missing or incorrect in AlertPanel.jsx
- **Note:** The API correctly returns 403 for viewer acknowledge attempts, so data is not actually corrupted — but the UI should never show the button in the first place

### Test That Detects This Bug
`tests/alerts.spec.ts` → `"BUG-003: viewer should NOT see acknowledge buttons (they do — UI RBAC bug)"`

This test logs in as viewer and asserts that `acknowledge-btn-alert-*` elements are NOT visible. The assertion **fails** because the buttons ARE rendered for viewers.

`tests/rbac.spec.ts` tests also confirm the RBAC patterns — the pattern of viewer seeing action buttons it shouldn't mirrors this bug.

### Fix
In `AlertPanel.jsx`, wrap the acknowledge button in a role check:
```javascript
// Example fix — only render for admin or operator:
{(currentUserRole === 'admin' || currentUserRole === 'operator') && (
  <button data-testid={`acknowledge-btn-${alert.id}`} onClick={() => acknowledgeAlert(alert.id)}>
    Acknowledge
  </button>
)}
```
The `currentUserRole` should come from `useAuth()` context (already available in the component tree).

---

## Summary Table

| Bug | Severity | Type | Detected By |
|-----|----------|------|-------------|
| BUG-001: MQTT payload missing `userId` | Medium | Data Integrity | mqtt.spec.ts, device-command.spec.ts |
| BUG-002: Alert sort ascending instead of descending | Low | UI / Display | alerts.spec.ts |
| BUG-003: Viewer sees acknowledge button | High | RBAC / Security | alerts.spec.ts, rbac.spec.ts |

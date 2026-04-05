// ============================================================
// SolarView EMS — In-Memory Data Store
// ============================================================

export const users = [
  { username: 'admin', password: 'admin123', role: 'admin' },
  { username: 'operator', password: 'oper123', role: 'operator' },
  { username: 'viewer', password: 'view123', role: 'viewer' },
];

export const sites = [
  {
    id: 'site-1',
    name: 'Riverside Solar Farm',
    location: 'Kitchener, ON',
    capacity: 5000, // kW
    assignedOperator: 'operator',
  },
  {
    id: 'site-2',
    name: 'Lakeview Battery Storage',
    location: 'Waterloo, ON',
    capacity: 3000,
    assignedOperator: 'operator',
  },
  {
    id: 'site-3',
    name: 'Highland Wind-Solar Hybrid',
    location: 'Cambridge, ON',
    capacity: 8000,
    assignedOperator: null,
  },
];

export const devices = [
  // Site 1 devices
  { id: 'inv-101', siteId: 'site-1', type: 'inverter', name: 'Inverter A', state: 'running' },
  { id: 'inv-102', siteId: 'site-1', type: 'inverter', name: 'Inverter B', state: 'stopped' },
  { id: 'bat-101', siteId: 'site-1', type: 'battery', name: 'Battery Bank 1', mode: 'idle' },
  // Site 2 devices
  { id: 'inv-201', siteId: 'site-2', type: 'inverter', name: 'Inverter C', state: 'running' },
  { id: 'bat-201', siteId: 'site-2', type: 'battery', name: 'Battery Bank 2', mode: 'charging' },
  { id: 'bat-202', siteId: 'site-2', type: 'battery', name: 'Battery Bank 3', mode: 'discharging' },
  // Site 3 devices
  { id: 'inv-301', siteId: 'site-3', type: 'inverter', name: 'Inverter D', state: 'running' },
  { id: 'inv-302', siteId: 'site-3', type: 'inverter', name: 'Inverter E', state: 'running' },
  { id: 'bat-301', siteId: 'site-3', type: 'battery', name: 'Battery Bank 4', mode: 'charging' },
];

// Mutable telemetry state — updated by telemetry simulator
export const telemetry = {
  'site-1': { powerOutput: 3200, batterySOC: 72, status: 'online', timestamp: new Date().toISOString() },
  'site-2': { powerOutput: 0, batterySOC: 45, status: 'online', timestamp: new Date().toISOString() },
  'site-3': { powerOutput: 6100, batterySOC: 88, status: 'online', timestamp: new Date().toISOString() },
};

// Mutable alerts list — new alerts added by simulator
let alertIdCounter = 100;
export const alerts = [
  {
    id: 'alert-1',
    siteId: 'site-1',
    severity: 'warning',
    message: 'Inverter B output below expected threshold',
    timestamp: new Date(Date.now() - 3600000).toISOString(),
    status: 'active',
    acknowledgedBy: null,
  },
  {
    id: 'alert-2',
    siteId: 'site-2',
    severity: 'critical',
    message: 'Battery Bank 2 temperature exceeding safe range',
    timestamp: new Date(Date.now() - 1800000).toISOString(),
    status: 'active',
    acknowledgedBy: null,
  },
  {
    id: 'alert-3',
    siteId: 'site-3',
    severity: 'info',
    message: 'Scheduled maintenance window starting in 2 hours',
    timestamp: new Date(Date.now() - 900000).toISOString(),
    status: 'active',
    acknowledgedBy: null,
  },
];

export function addAlert(alert) {
  alertIdCounter++;
  const newAlert = {
    id: `alert-${alertIdCounter}`,
    ...alert,
    status: 'active',
    acknowledgedBy: null,
  };
  alerts.push(newAlert);
  return newAlert;
}

export function getDevicesForSite(siteId) {
  return devices.filter((d) => d.siteId === siteId);
}

export function getAlertsForSite(siteId) {
  return alerts.filter((a) => a.siteId === siteId);
}

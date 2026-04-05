import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext.jsx';

// Severity sort order: critical first, then warning, then info
const severityOrder = { critical: 0, warning: 1, info: 2 };

export default function AlertPanel({ siteId, mqttAlerts = [] }) {
  const { user, apiFetch } = useAuth();
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchAlerts = useCallback(async () => {
    try {
      const url = siteId ? `/api/alerts?siteId=${siteId}` : '/api/alerts';
      const res = await apiFetch(url);
      if (res.ok) {
        const data = await res.json();
        setAlerts(data);
      }
    } catch (err) {
      console.error('Failed to fetch alerts:', err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, siteId]);

  useEffect(() => {
    fetchAlerts();
    // Refresh alerts every 15 seconds
    const interval = setInterval(fetchAlerts, 15000);
    return () => clearInterval(interval);
  }, [fetchAlerts]);

  // Merge MQTT-delivered alerts with fetched alerts
  useEffect(() => {
    if (mqttAlerts.length > 0) {
      setAlerts((prev) => {
        const existingIds = new Set(prev.map((a) => a.id));
        const newAlerts = mqttAlerts.filter((a) => !existingIds.has(a.id));
        return [...prev, ...newAlerts.map((a) => ({ ...a, status: 'active', acknowledgedBy: null }))];
      });
    }
  }, [mqttAlerts]);

  const handleAcknowledge = async (alertId) => {
    try {
      const res = await apiFetch(`/api/alerts/${alertId}/acknowledge`, { method: 'POST' });
      if (res.ok) {
        setAlerts((prev) =>
          prev.map((a) =>
            a.id === alertId ? { ...a, status: 'acknowledged', acknowledgedBy: user.username } : a
          )
        );
      }
    } catch (err) {
      console.error('Failed to acknowledge alert:', err);
    }
  };

  // Sort alerts: by severity (critical > warning > info), then by timestamp
  // *** BUG (intentional): timestamp sort within same severity is ASCENDING (oldest first)
  // *** It should be DESCENDING (newest first) ***
  const sortedAlerts = [...alerts].sort((a, b) => {
    const sevDiff = severityOrder[a.severity] - severityOrder[b.severity];
    if (sevDiff !== 0) return sevDiff;
    // Bug: should be b.timestamp - a.timestamp for newest first
    return new Date(a.timestamp) - new Date(b.timestamp);
  });

  if (loading) {
    return <div className="alert-panel" data-testid="alert-panel"><p>Loading alerts...</p></div>;
  }

  return (
    <div className="alert-panel" data-testid="alert-panel">
      <h2>Alerts {siteId && `— ${siteId}`}</h2>

      {/* Critical alert banner */}
      {sortedAlerts.some((a) => a.severity === 'critical' && a.status === 'active') && (
        <div className="critical-banner" data-testid="critical-alert-banner" role="alert">
          Active critical alerts require immediate attention
        </div>
      )}

      {sortedAlerts.length === 0 ? (
        <p className="no-alerts" data-testid="no-alerts">No alerts</p>
      ) : (
        <div className="alert-list" data-testid="alert-list">
          {sortedAlerts.map((alert) => (
            <div
              key={alert.id}
              className={`alert-item alert-${alert.severity} ${alert.status === 'acknowledged' ? 'alert-acked' : ''}`}
              data-testid={`alert-${alert.id}`}
              data-severity={alert.severity}
              data-status={alert.status}
            >
              <div className="alert-content">
                <span className={`severity-badge severity-${alert.severity}`} data-testid="alert-severity">
                  {alert.severity.toUpperCase()}
                </span>
                <span className="alert-message" data-testid="alert-message">{alert.message}</span>
                <span className="alert-time" data-testid="alert-timestamp">
                  {new Date(alert.timestamp).toLocaleTimeString()}
                </span>
                {alert.status === 'acknowledged' && (
                  <span className="alert-acked-by" data-testid="alert-acknowledged-by">
                    Ack by {alert.acknowledgedBy}
                  </span>
                )}
              </div>

              {/* *** BUG (intentional): Acknowledge button visible for ALL roles including 'viewer' ***
                  *** It should only be visible for 'admin' and 'operator' roles ***
                  *** The server will reject the request, but the button shouldn't be shown at all *** */}
              {alert.status === 'active' && (
                <button
                  className="btn btn-sm btn-acknowledge"
                  data-testid={`acknowledge-btn-${alert.id}`}
                  onClick={() => handleAcknowledge(alert.id)}
                >
                  Acknowledge
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

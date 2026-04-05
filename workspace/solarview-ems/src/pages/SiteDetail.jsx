import React, { useState, useEffect, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import mqtt from 'mqtt';
import { useAuth } from '../context/AuthContext.jsx';
import DeviceControl from '../components/DeviceControl.jsx';
import AlertPanel from '../components/AlertPanel.jsx';

export default function SiteDetail() {
  const { siteId } = useParams();
  const { apiFetch } = useAuth();
  const [site, setSite] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [mqttAlerts, setMqttAlerts] = useState([]);
  const [devices, setDevices] = useState([]);
  const mqttClient = useRef(null);

  // Fetch site details
  useEffect(() => {
    async function fetchSite() {
      try {
        const res = await apiFetch(`/api/sites/${siteId}`);
        if (res.ok) {
          const data = await res.json();
          setSite(data);
          setDevices(data.devices || []);
        } else {
          setError('Site not found');
        }
      } catch (err) {
        setError('Failed to load site');
      } finally {
        setLoading(false);
      }
    }
    fetchSite();
  }, [apiFetch, siteId]);

  // Connect to MQTT for real-time updates
  useEffect(() => {
    const client = mqtt.connect('ws://localhost:9884');
    mqttClient.current = client;

    client.on('connect', () => {
      console.log(`[SiteDetail] MQTT connected for ${siteId}`);
      // Subscribe to this site's telemetry
      client.subscribe(`sites/${siteId}/telemetry`);
      // Subscribe to command acks for all devices at this site
      client.subscribe(`commands/${siteId}/+/ack`);
      // Subscribe to alerts for this site
      client.subscribe(`alerts/${siteId}`);
    });

    client.on('message', (topic, message) => {
      try {
        const payload = JSON.parse(message.toString());

        if (topic === `sites/${siteId}/telemetry`) {
          setSite((prev) =>
            prev
              ? {
                  ...prev,
                  powerOutput: payload.powerOutput,
                  batterySOC: payload.batterySOC,
                  status: payload.status,
                  timestamp: payload.timestamp,
                }
              : prev
          );
        } else if (topic.startsWith(`commands/${siteId}/`) && topic.endsWith('/ack')) {
          // Extract deviceId from topic: commands/{siteId}/{deviceId}/ack
          const parts = topic.split('/');
          const deviceId = parts[2];

          // Update device with ack info
          setDevices((prev) =>
            prev.map((d) => {
              if (d.id === deviceId) {
                // Update device state based on accepted command
                const updated = { ...d, _lastAck: payload };
                if (payload.status === 'accepted') {
                  if (d.type === 'inverter') {
                    updated.state = payload.action === 'start' ? 'running' : 'stopped';
                  } else {
                    updated.mode = payload.action;
                  }
                }
                return updated;
              }
              return d;
            })
          );
        } else if (topic === `alerts/${siteId}`) {
          setMqttAlerts((prev) => [...prev, payload]);
        }
      } catch (err) {
        console.error('[SiteDetail] MQTT message parse error:', err);
      }
    });

    return () => {
      client.end();
    };
  }, [siteId]);

  if (loading) {
    return (
      <div className="page" data-testid="site-detail-page">
        <p>Loading site details...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="page" data-testid="site-detail-page">
        <p className="error-message">{error}</p>
        <Link to="/dashboard">Back to Dashboard</Link>
      </div>
    );
  }

  const statusClass = {
    online: 'status-online',
    offline: 'status-offline',
    fault: 'status-fault',
  }[site.status] || 'status-offline';

  return (
    <div className="page" data-testid="site-detail-page">
      <Link to="/dashboard" className="back-link" data-testid="back-to-dashboard">
        &larr; Back to Dashboard
      </Link>

      <header className="site-detail-header">
        <div>
          <h1 data-testid="site-detail-name">{site.name}</h1>
          <p className="site-location" data-testid="site-detail-location">{site.location}</p>
        </div>
        <span className={`status-badge status-lg ${statusClass}`} data-testid="site-detail-status">
          {site.status}
        </span>
      </header>

      <div className="telemetry-panel" data-testid="telemetry-panel">
        <div className="telemetry-card">
          <span className="telemetry-label">Power Output</span>
          <span className="telemetry-value" data-testid="telemetry-power">
            {site.powerOutput?.toLocaleString()} kW
          </span>
        </div>
        <div className="telemetry-card">
          <span className="telemetry-label">Battery SOC</span>
          <span className="telemetry-value" data-testid="telemetry-battery">
            {site.batterySOC}%
          </span>
        </div>
        <div className="telemetry-card">
          <span className="telemetry-label">Capacity</span>
          <span className="telemetry-value" data-testid="telemetry-capacity">
            {site.capacity?.toLocaleString()} kW
          </span>
        </div>
      </div>

      <section className="devices-section">
        <h2>Devices</h2>
        <div className="device-grid" data-testid="device-grid">
          {devices.map((device) => (
            <DeviceControl key={device.id} device={device} siteId={siteId} />
          ))}
        </div>
      </section>

      <section className="alerts-section">
        <AlertPanel siteId={siteId} mqttAlerts={mqttAlerts} />
      </section>
    </div>
  );
}

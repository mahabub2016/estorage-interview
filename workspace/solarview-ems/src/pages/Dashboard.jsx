import React, { useState, useEffect, useRef } from 'react';
import mqtt from 'mqtt';
import { useAuth } from '../context/AuthContext.jsx';
import SiteCard from '../components/SiteCard.jsx';
import AlertPanel from '../components/AlertPanel.jsx';

export default function Dashboard() {
  const { apiFetch } = useAuth();
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [mqttAlerts, setMqttAlerts] = useState([]);
  const mqttClient = useRef(null);

  // Fetch initial site data
  useEffect(() => {
    async function fetchSites() {
      try {
        const res = await apiFetch('/api/sites');
        if (res.ok) {
          const data = await res.json();
          setSites(data);
        }
      } catch (err) {
        console.error('Failed to fetch sites:', err);
      } finally {
        setLoading(false);
      }
    }
    fetchSites();
  }, [apiFetch]);

  // Connect to MQTT for real-time telemetry and alerts
  useEffect(() => {
    const client = mqtt.connect('ws://localhost:9884');
    mqttClient.current = client;

    client.on('connect', () => {
      console.log('[Dashboard] MQTT connected');
      client.subscribe('sites/+/telemetry');
      client.subscribe('alerts/+');
    });

    client.on('message', (topic, message) => {
      try {
        const payload = JSON.parse(message.toString());

        if (topic.startsWith('sites/') && topic.endsWith('/telemetry')) {
          // Update site telemetry
          setSites((prev) =>
            prev.map((site) =>
              site.id === payload.siteId
                ? {
                    ...site,
                    powerOutput: payload.powerOutput,
                    batterySOC: payload.batterySOC,
                    status: payload.status,
                    timestamp: payload.timestamp,
                  }
                : site
            )
          );
        } else if (topic.startsWith('alerts/')) {
          // Add new alert
          setMqttAlerts((prev) => [...prev, payload]);
        }
      } catch (err) {
        console.error('[Dashboard] MQTT message parse error:', err);
      }
    });

    return () => {
      client.end();
    };
  }, []);

  if (loading) {
    return (
      <div className="page" data-testid="dashboard-page">
        <p>Loading dashboard...</p>
      </div>
    );
  }

  return (
    <div className="page" data-testid="dashboard-page">
      <header className="page-header">
        <h1>Site Dashboard</h1>
        <p className="page-subtitle">
          {sites.length} sites monitored — data refreshes every 5 seconds
        </p>
      </header>

      <div className="site-grid" data-testid="site-grid">
        {sites.map((site) => (
          <SiteCard key={site.id} site={site} />
        ))}
      </div>

      <AlertPanel mqttAlerts={mqttAlerts} />
    </div>
  );
}

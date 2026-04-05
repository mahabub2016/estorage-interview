import React from 'react';
import { useNavigate } from 'react-router-dom';

export default function SiteCard({ site }) {
  const navigate = useNavigate();

  const statusClass = {
    online: 'status-online',
    offline: 'status-offline',
    fault: 'status-fault',
  }[site.status] || 'status-offline';

  return (
    <div
      className="site-card"
      data-testid={`site-card-${site.id}`}
      onClick={() => navigate(`/sites/${site.id}`)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && navigate(`/sites/${site.id}`)}
    >
      <div className="site-card-header">
        <h3 className="site-name" data-testid="site-name">{site.name}</h3>
        <span className={`status-badge ${statusClass}`} data-testid="site-status">
          {site.status}
        </span>
      </div>

      <p className="site-location" data-testid="site-location">{site.location}</p>

      <div className="site-metrics">
        <div className="metric">
          <span className="metric-label">Power Output</span>
          <span className="metric-value" data-testid="site-power">
            {site.powerOutput.toLocaleString()} kW
          </span>
        </div>
        <div className="metric">
          <span className="metric-label">Battery SOC</span>
          <span className="metric-value" data-testid="site-battery">
            {site.batterySOC}%
          </span>
        </div>
      </div>
    </div>
  );
}

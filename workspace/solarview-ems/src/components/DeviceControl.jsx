import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';

export default function DeviceControl({ device, siteId, onCommandAck }) {
  const { user, apiFetch } = useAuth();
  const [commandStatus, setCommandStatus] = useState(null); // null | 'sending' | 'sent' | 'accepted' | 'rejected'
  const [statusMessage, setStatusMessage] = useState('');

  const canControl = user?.role === 'admin' || user?.role === 'operator';

  const sendCommand = async (action) => {
    setCommandStatus('sending');
    setStatusMessage('');

    try {
      const res = await apiFetch(`/api/sites/${siteId}/devices/${device.id}/command`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });

      const data = await res.json();

      if (res.ok) {
        setCommandStatus('sent');
        setStatusMessage(data.message);
      } else {
        setCommandStatus(null);
        setStatusMessage(data.error || 'Command failed');
      }
    } catch (err) {
      setCommandStatus(null);
      setStatusMessage('Network error — could not send command');
    }
  };

  // Called when MQTT ack arrives (from parent component)
  const handleAck = (ackData) => {
    setCommandStatus(ackData.status);
    setStatusMessage(ackData.reason);
    if (onCommandAck) onCommandAck(device.id, ackData);
  };

  // Expose handleAck via a ref-like pattern (parent will pass ack data as prop)
  React.useEffect(() => {
    if (device._lastAck) {
      handleAck(device._lastAck);
    }
  }, [device._lastAck]);

  const isInverter = device.type === 'inverter';
  const actions = isInverter ? ['start', 'stop'] : ['charge', 'discharge', 'idle'];

  return (
    <div className="device-card" data-testid={`device-${device.id}`}>
      <div className="device-header">
        <h4 className="device-name" data-testid="device-name">{device.name}</h4>
        <span className="device-type" data-testid="device-type">{device.type}</span>
      </div>

      <div className="device-state" data-testid="device-state">
        <span className="state-label">Current State:</span>
        <span className="state-value" data-testid="device-current-state">
          {isInverter ? device.state : device.mode}
        </span>
      </div>

      {canControl ? (
        <div className="device-actions" data-testid="device-actions">
          {actions.map((action) => (
            <button
              key={action}
              className={`btn btn-sm btn-action btn-${action}`}
              data-testid={`command-btn-${action}`}
              onClick={() => sendCommand(action)}
              disabled={commandStatus === 'sending'}
            >
              {action.charAt(0).toUpperCase() + action.slice(1)}
            </button>
          ))}
        </div>
      ) : (
        <p className="no-control" data-testid="no-control-message">
          View-only access — device controls are disabled for your role
        </p>
      )}

      {commandStatus && (
        <div
          className={`command-status command-${commandStatus}`}
          data-testid="command-status"
          data-status={commandStatus}
        >
          {commandStatus === 'sending' && 'Sending command...'}
          {commandStatus === 'sent' && `Command Sent — ${statusMessage}`}
          {commandStatus === 'accepted' && `Accepted — ${statusMessage}`}
          {commandStatus === 'rejected' && `Rejected — ${statusMessage}`}
        </div>
      )}
    </div>
  );
}

import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <nav className="navbar" data-testid="navbar">
      <div className="navbar-brand">
        <Link to="/dashboard" className="navbar-logo">
          SolarView EMS
        </Link>
      </div>

      <div className="navbar-links">
        <Link to="/dashboard" className="nav-link" data-testid="nav-dashboard">
          Dashboard
        </Link>
        {user?.role === 'admin' && (
          <Link to="/users" className="nav-link" data-testid="nav-users">
            User Management
          </Link>
        )}
      </div>

      <div className="navbar-user">
        <span className="user-info" data-testid="user-info">
          {user?.username}{' '}
          <span className={`role-badge role-${user?.role}`} data-testid="user-role">
            {user?.role}
          </span>
        </span>
        <button onClick={handleLogout} className="btn btn-logout" data-testid="logout-button">
          Logout
        </button>
      </div>
    </nav>
  );
}

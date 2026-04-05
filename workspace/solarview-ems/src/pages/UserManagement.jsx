import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext.jsx';

export default function UserManagement() {
  const { apiFetch } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchUsers() {
      try {
        const res = await apiFetch('/api/users');
        if (res.ok) {
          const data = await res.json();
          setUsers(data);
        }
      } catch (err) {
        console.error('Failed to fetch users:', err);
      } finally {
        setLoading(false);
      }
    }
    fetchUsers();
  }, [apiFetch]);

  if (loading) {
    return (
      <div className="page" data-testid="user-management-page">
        <p>Loading users...</p>
      </div>
    );
  }

  return (
    <div className="page" data-testid="user-management-page">
      <header className="page-header">
        <h1>User Management</h1>
        <p className="page-subtitle">Admin access only</p>
      </header>

      <table className="users-table" data-testid="users-table">
        <thead>
          <tr>
            <th>Username</th>
            <th>Role</th>
          </tr>
        </thead>
        <tbody>
          {users.map((user) => (
            <tr key={user.username} data-testid={`user-row-${user.username}`}>
              <td data-testid="user-username">{user.username}</td>
              <td>
                <span className={`role-badge role-${user.role}`} data-testid="user-role-badge">
                  {user.role}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

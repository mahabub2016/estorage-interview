// ============================================================
// SolarView EMS — Authentication & Authorization
// ============================================================

import jwt from 'jsonwebtoken';
import { users } from './data.js';

const JWT_SECRET = 'solarview-assessment-secret-key';
const TOKEN_EXPIRY = '8h';

export function authenticate(username, password) {
  const user = users.find((u) => u.username === username && u.password === password);
  if (!user) return null;

  const token = jwt.sign({ username: user.username, role: user.role }, JWT_SECRET, {
    expiresIn: TOKEN_EXPIRY,
  });

  return { token, user: { username: user.username, role: user.role } };
}

export function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
}

// Two middlewares used by every protected route.
import jwt from 'jsonwebtoken';

// requireAuth: checks for a valid JWT in the Authorization header.
// If valid, attaches the decoded payload to req.user so routes can read
// req.user.role, req.user.user_id, req.user.branch_id.
export function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header) return res.status(401).json({ error: 'No token' });

  const token = header.split(' ')[1];   // format: "Bearer <token>"
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

// requireRole: only lets certain roles through.
// Usage: router.post('/', requireAuth, requireRole('MD'), handler)
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    next();
  };
}
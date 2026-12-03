export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    const role = req.user?.role || 'farmer';
    if (!allowedRoles.includes(role)) {
      return res.status(403).json({ error: 'Insufficient permissions for this action' });
    }
    next();
  };
}

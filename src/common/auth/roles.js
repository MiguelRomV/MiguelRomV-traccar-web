export const SUPER_ADMIN = "SUPER_ADMIN";
export const ADMIN = "ADMIN";
export const MANAGER = "MANAGER";
export const VIEWER = "VIEWER";

export function getUserRole(user) {
  if (user?.attributes?.is_super_admin === true) return SUPER_ADMIN;
  const role = user?.attributes?.tenant_role;
  if ([ADMIN, MANAGER, VIEWER].includes(role)) return role;
  if (user?.administrator === true) return SUPER_ADMIN;
  return user?.attributes?.role === MANAGER ? MANAGER : VIEWER;
}

export const rolePermissions = {
  [SUPER_ADMIN]: ["*"],
  [ADMIN]: [
    "map",
    "dashboard",
    "events",
    "commands",
    "reports",
    "settings",
    "services",
    "deliveries",
    "expenses",
    "photos",
    "video",
    "chat",
    "help",
    "notifications",
    "crm",
    "billing",
    "tenant",
    "devices",
    "users",
  ],
  [MANAGER]: [
    "map",
    "replay",
    "help",
    "settings",
    "reports",
    "commands",
    "notifications",
    "geofences",
    "georoutes",
    "mirror",
  ],
  [VIEWER]: ["map", "help"],
};

export const canRole = (role, action) =>
  (rolePermissions[role] || []).some(
    (permission) => permission === "*" || permission === action,
  );

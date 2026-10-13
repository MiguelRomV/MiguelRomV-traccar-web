import test from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN,
  MANAGER,
  SUPER_ADMIN,
  VIEWER,
  canRole,
  getUserRole,
} from "../../src/common/auth/roles.js";

test("super privileges require an explicit trusted super flag or legacy Traccar administrator", () => {
  assert.equal(
    getUserRole({ administrator: true, attributes: {} }),
    SUPER_ADMIN,
  );
  assert.equal(
    getUserRole({ attributes: { is_super_admin: true } }),
    SUPER_ADMIN,
  );
  assert.equal(
    getUserRole({
      administrator: "true",
      attributes: { is_super_admin: "true", tenant_role: "SUPER_ADMIN" },
    }),
    VIEWER,
  );
  assert.equal(getUserRole({ attributes: { role: "ADMIN" } }), VIEWER);
});

test("tenant admins retain normal management without gaining the super panel", () => {
  const role = getUserRole({
    administrator: false,
    attributes: { tenant_role: ADMIN },
  });
  assert.equal(role, ADMIN);
  for (const permission of ["devices", "users", "billing", "tenant", "map"])
    assert.equal(canRole(role, permission), true);
  assert.equal(canRole(role, "super"), false);
  assert.equal(canRole(SUPER_ADMIN, "super"), true);
});

test("manager can create devices without billing/users privileges; viewer cannot", () => {
  for (const role of [MANAGER, VIEWER]) {
    assert.equal(canRole(role, "map"), true);
    assert.equal(canRole(role, "help"), true);
    for (const permission of ["billing", "users", "tenant", "super"])
      assert.equal(canRole(role, permission), false);
  }
  assert.equal(canRole(MANAGER, "devices"), true);
  assert.equal(canRole(VIEWER, "devices"), false);
  assert.equal(getUserRole(null), VIEWER);
  assert.equal(getUserRole({ attributes: { tenant_role: "unknown" } }), VIEWER);
});

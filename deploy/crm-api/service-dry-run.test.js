import { serviceDryRun } from "./service-billing.js";
import test from "node:test";
import assert from "node:assert/strict";
test("Dry-run only reads, lists due users, excludes already suspended and never creates a transport", async () => {
  const commands = [];
  const conn = {
    query: async (q) => {
      commands.push(q);
      return {
        rows: q.startsWith("SELECT")
          ? [
              {
                id: 10,
                name: "Reminder QA",
                tenant_id: 2,
                expirationtime: "2026-10-18T18:00:00Z",
                attributes: "{}",
              },
              {
                id: 11,
                name: "Suspend QA",
                tenant_id: 2,
                expirationtime: "2026-10-13T18:00:00Z",
                attributes: "{}",
              },
              {
                id: 12,
                name: "Already QA",
                tenant_id: 2,
                expirationtime: "2026-10-13T18:00:00Z",
                attributes: '{"suspended":true}',
              },
            ]
          : [],
      };
    },
    release: () => commands.push("RELEASE"),
  };
  const result = await serviceDryRun(
    { connect: async () => conn },
    { now: new Date("2026-10-15T18:00:00Z") },
  );
  assert.equal(result.reminderCount, 1);
  assert.equal(result.reminders[0].type, "3d");
  assert.equal(result.suspendibleCount, 1);
  assert.equal(result.suspendible[0].userId, 11);
  assert.equal(result.writes, 0);
  assert.equal(result.messages, 0);
  assert.equal(result.pushes, 0);
  assert(commands[0].endsWith("READ ONLY"));
  assert(!commands.some((q) => /^(INSERT|UPDATE|DELETE)/.test(q)));
});

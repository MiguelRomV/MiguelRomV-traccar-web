import test from "node:test";
import assert from "node:assert/strict";
import { newestEvents } from "../../src/notifications/newestEvents.js";
test("descending order before pagination and stable ties", () => {
  const items = Array.from({ length: 26 }, (_, i) => ({
    id: i + 1,
    eventTime: new Date(1700000000000 + i * 1000).toISOString(),
  }));
  const sorted = newestEvents(items);
  assert.equal(sorted.slice(0, 25)[0].id, 26);
  assert.equal(sorted.slice(25)[0].id, 1);
  assert.equal(items[0].id, 1);
  assert.deepEqual(
    newestEvents([
      { id: 1, eventTime: items[0].eventTime },
      { id: 2, eventTime: items[0].eventTime },
    ]).map((e) => e.id),
    [2, 1],
  );
});

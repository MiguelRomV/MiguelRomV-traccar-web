import test from "node:test";
import assert from "node:assert/strict";
import { commandAcknowledgement } from "../../src/commands/commandResult.js";
const sentAt = Date.parse("2026-10-11T07:00:00Z");
const event = (result) => ({
  type: "commandResult",
  deviceId: 263,
  eventTime: "2026-10-11T07:00:01Z",
  attributes: { result },
});
test("a positive GPS result is required", () => {
  assert.equal(
    commandAcknowledgement(event("not successful"), 263, sentAt),
    "failed",
  );
  assert.equal(commandAcknowledgement(event("OK"), 263, sentAt), "success");
  assert.equal(
    commandAcknowledgement(
      event(
        "Already in the state of fuel supply to resume, the command is not running!",
      ),
      263,
      sentAt,
    ),
    "failed",
  );
  assert.equal(
    commandAcknowledgement(event("Unknown response"), 263, sentAt),
    null,
  );
  assert.equal(
    commandAcknowledgement({ ...event("OK"), type: "ignitionOn" }, 263, sentAt),
    null,
  );
  assert.equal(commandAcknowledgement(event("OK"), 264, sentAt), null);
  assert.equal(commandAcknowledgement(event("OK"), 263, sentAt + 2000), null);
  assert.equal(
    commandAcknowledgement(event("Execution failed"), 263, sentAt),
    "failed",
  );
});

import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const workflow = JSON.parse(
  fs.readFileSync(
    new URL("../../deploy/n8n/whatsapp-workflow.json", import.meta.url),
    "utf8",
  ),
);
const source = (name) =>
  workflow.nodes.find((n) => n.name === name).parameters.jsCode;
const execute = (name, context) =>
  vm.runInNewContext(`(function(){${source(name)}})()`, context);
const parse = (payload) =>
  execute("Parse Event", { $input: { first: () => ({ json: payload }) } })[0]
    .json;
const event = parse({
  body: [
    {
      body: {
        event: {
          type: "ignitionOn",
          deviceId: 263,
          eventTime: "2026-10-11T07:00:00Z",
        },
        device: { name: "MOTO QA" },
      },
    },
  ],
});
assert.equal(event.deviceId, 263);
assert.equal(event.normalizedType, "ignitionOn");
assert.equal(
  parse({
    event: {
      type: "commandResult",
      attributes: { result: "Already restore, not running!" },
    },
  }).normalizedType,
  null,
);
const attrs = { whatsappEvents: '["ignitionOn"]', whatsappDevices: '["263"]' };
const filter = (phone, attributes = attrs) =>
  execute("Filter + Build Messages", {
    $: () => ({ first: () => ({ json: event }) }),
    $input: { all: () => [{ json: { id: 1, phone, attrs: attributes } }] },
  });
assert.equal(filter("+52 238 219 2708")[0].json.phone, "522382192708");
assert.equal(filter("2382192708")[0].json.phone, "522382192708");
assert.ok(filter("2382192708")[0].json.message.includes("\n"));
assert.equal(filter("bad-phone").length, 0);
assert.equal(
  filter("2382192708", { ...attrs, whatsappDevices: [1] }).length,
  0,
);
assert.equal(
  filter("2382192708", { ...attrs, whatsappEvents: ["ignitionOff"] }).length,
  0,
);
console.log(
  "Workflow: nested payload, device/event filtering, phone normalization and negative results OK",
);

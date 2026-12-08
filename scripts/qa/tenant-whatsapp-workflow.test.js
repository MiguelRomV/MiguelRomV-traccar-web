import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import test from "node:test";

const workflow = JSON.parse(
  fs.readFileSync(
    new URL("../../deploy/n8n/whatsapp-workflow.json", import.meta.url),
    "utf8",
  ),
);
const node = (name) => workflow.nodes.find((entry) => entry.name === name);
const execute = (name, context) =>
  vm.runInNewContext(
    `(function(){${node(name).parameters.jsCode}})()`,
    context,
  );

test("Ignition workflow sends through tenant service; no provider key or principal instance is embedded", () => {
  const send = node("Send WhatsApp").parameters;
  assert.equal(send.url, "http://127.0.0.1:8090/api/internal/tenant-whatsapp");
  assert.equal(send.method, "POST");
  assert(
    send.headerParameters.parameters
      .find((header) => header.name === "Authorization")
      .value.includes("TRACCAR_SERVICE_TOKEN"),
  );
  assert(!JSON.stringify(send).includes("EVOLUTION_API_KEY"));
  assert(!JSON.stringify(send).includes("sendText/vigilateh"));
  const payload = vm.runInNewContext(send.jsonBody.slice(3, -2), {
    $json: {
      userId: 21,
      deviceId: 201,
      normalizedType: "ignitionOn",
      message: "QA",
      phone: "+525550100999",
      tenant_id: 99,
    },
  });
  assert.deepEqual(JSON.parse(payload), {
    userId: 21,
    deviceId: 201,
    type: "ignitionOn",
    message: "QA",
  });
  const sql = node("Get Recipients").parameters.query;
  assert(sql.includes("JOIN tc_tenant_members"));
  assert(sql.includes("t.status='active'"));
  assert(sql.includes("::jsonb->>'tenant_id'=t.id::text"));
  assert(sql.includes("whatsappExpiresAt"));
});

test("Existing ignition parse, paid recipient preferences, phone, push branch and activation remain intact", () => {
  assert.equal(workflow.active, true);
  const event = execute("Parse Event", {
    $input: {
      first: () => ({
        json: {
          body: {
            event: {
              type: "ignitionOn",
              deviceId: 201,
              eventTime: "2026-10-12T12:00:00Z",
            },
            device: { name: "QA vehicle" },
          },
        },
      }),
    },
  })[0].json;
  assert.equal(event.normalizedType, "ignitionOn");
  assert.equal(event.deviceId, 201);
  const build = (attrs) =>
    execute("Filter + Build Messages", {
      $: () => ({ first: () => ({ json: event }) }),
      $input: {
        all: () => [{ json: { id: 21, phone: "+52 555 010 0121", attrs } }],
      },
    });
  const attrs = { whatsappEvents: ["ignitionOn"], whatsappDevices: [201] };
  const out = build(attrs)[0].json;
  assert.equal(out.userId, 21);
  assert.equal(out.deviceId, 201);
  assert.equal(out.normalizedType, "ignitionOn");
  assert.equal(out.phone, "525550100121");
  assert(out.message.includes("Ignición encendida"));
  assert.equal(build({ ...attrs, whatsappDevices: [301] })[0].json.phone, "");
  assert.equal(
    build({ ...attrs, whatsappEvents: ["ignitionOff"] })[0].json.phone,
    "",
  );
  assert(
    workflow.connections["Has Recipients?"].main[1].some(
      (item) => item.node === "Send App Push",
    ),
  );
  assert(
    workflow.connections["Loop Over Recipients"].main[0].some(
      (item) => item.node === "Send App Push",
    ),
  );
});

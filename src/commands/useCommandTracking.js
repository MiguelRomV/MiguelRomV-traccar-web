import { useCallback, useEffect, useRef } from "react";
import fetchOrThrow from "../common/util/fetchOrThrow";
export default function useCommandTracking({ positions, events, onChange }) {
  const commandsRef = useRef(new Map());
  const finish = useCallback(
    async (record, status) => {
      commandsRef.current.delete(record.historyId);
      try {
        await fetchOrThrow("/api/commands/history/" + record.historyId, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        });
      } catch {
        /* Delivery status still requires review if history service is unavailable. */
      }
      onChange();
    },
    [onChange],
  );
  const send = useCallback(
    async (payload) => {
      let status = "sent";
      try {
        await fetchOrThrow("/api/commands/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } catch {
        status = "failed";
      }
      const saved = await (
        await fetchOrThrow("/api/commands/history", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            device_id: payload.deviceId,
            type: payload.type,
            command_text:
              payload.type === "custom"
                ? payload.attributes.data
                : payload.type,
            method: payload.textChannel ? "sms" : "gprs",
            status,
          }),
        })
      ).json();
      if (status === "sent")
        commandsRef.current.set(saved.id, {
          historyId: saved.id,
          payload,
          sentAt: Date.now(),
          nextRetry: Date.now() + 15000,
          retries: 0,
          expectedIgnition:
            payload.type === "engineStop"
              ? false
              : payload.type === "engineResume"
                ? true
                : null,
          initialIgnition: positions[payload.deviceId]?.attributes?.ignition,
        });
      onChange();
      if (status === "failed") throw new Error("El GPS no aceptó el comando");
    },
    [onChange, positions],
  );
  useEffect(() => {
    let running = false;
    const timer = setInterval(async () => {
      if (running) return;
      running = true;
      try {
        for (const record of commandsRef.current.values()) {
          const deviceId = record.payload.deviceId;
          const acknowledged =
            events.some(
              (e) =>
                e.deviceId === deviceId &&
                e.type === "commandResult" &&
                Date.parse(e.eventTime) >= record.sentAt,
            ) ||
            (record.expectedIgnition != null &&
              record.initialIgnition !== record.expectedIgnition &&
              positions[deviceId]?.attributes?.ignition ===
                record.expectedIgnition);
          if (acknowledged) {
            await finish(record, "success");
            continue;
          }
          if (Date.now() < record.nextRetry) continue;
          if (record.retries >= 5) {
            await finish(record, "failed");
            continue;
          }
          record.retries += 1;
          record.nextRetry = Date.now() + 15000;
          try {
            await fetchOrThrow("/api/commands/send", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(record.payload),
            });
          } catch {
            if (record.retries >= 5) await finish(record, "failed");
          }
        }
      } finally {
        running = false;
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [events, positions, finish]);
  return send;
}

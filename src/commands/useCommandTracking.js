import { useCallback, useEffect, useRef } from "react";
import fetchOrThrow from "../common/util/fetchOrThrow";
import { commandAcknowledgement, COMMAND_TIMEOUT } from "./commandResult";
export default function useCommandTracking({ events, onChange }) {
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
      } finally {
        onChange();
      }
    },
    [onChange],
  );
  const send = useCallback(
    async (payload) => {
      const sentAt = Date.now();
      const saved = await (
        await fetchOrThrow("/api/commands/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        })
      ).json();
      commandsRef.current.set(saved.historyId, {
        historyId: saved.historyId,
        payload,
        sentAt,
      });
      onChange();
    },
    [onChange],
  );
  useEffect(() => {
    let running = false;
    const timer = setInterval(async () => {
      if (running) return;
      running = true;
      try {
        for (const record of commandsRef.current.values()) {
          const ack = events
            .map((e) =>
              commandAcknowledgement(e, record.payload.deviceId, record.sentAt),
            )
            .find(Boolean);
          if (ack || Date.now() - record.sentAt >= COMMAND_TIMEOUT) {
            try {
              await finish(record, ack || "failed");
            } catch {
              /* History refresh exposes persistence failures; never resend a physical command. */
            }
          }
        }
      } finally {
        running = false;
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [events, finish]);
  return send;
}

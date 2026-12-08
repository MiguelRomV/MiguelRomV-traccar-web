import PageHeader from "../common/components/v2/PageHeader";
import EmptyState from "../common/components/v2/EmptyState";
import { useToast } from "../common/components/v2/Toast";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { Alert, Box, Paper, Typography } from "@mui/material";
import DeviceList from "../commands/components/DeviceList";
import CommandSender from "../commands/components/CommandSender";
import CommandHistory from "../commands/components/CommandHistory";
import useCommandTracking from "../commands/useCommandTracking";
import fetchOrThrow from "../common/util/fetchOrThrow";
import useCurrentRole from "../common/auth/useCurrentRole";

export default function CommandsPage() {
  const { isAdmin } = useCurrentRole();
  const toast = useToast();
  const devices = useSelector((s) => s.devices.items),
    user = useSelector((s) => s.session.user),
    positions = useSelector((s) => s.session.positions),
    events = useSelector((s) => s.events.items),
    textEnabled = useSelector((s) => s.session.server.textEnabled);
  const list = useMemo(() => Object.values(devices), [devices]);
  const [active, setActive] = useState(),
    [selected, setSelected] = useState([]),
    [types, setTypes] = useState([]),
    [sending, setSending] = useState(false),
    [feedback, setFeedback] = useState(),
    [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const sendCommand = useCommandTracking({
    positions,
    events,
    onChange: refresh,
  });

  useEffect(() => {
    const ctrl = new AbortController();
    setTypes([]);
    Promise.all(
      selected.map(async (deviceId) =>
        (
          await (
            await fetchOrThrow(
              "/api/commands/types?" + new URLSearchParams({ deviceId }),
              { signal: ctrl.signal },
            )
          ).json()
        ).map((v) => v.type),
      ),
    )
      .then((results) =>
        setTypes(
          results.length
            ? results[0].filter((type) =>
                results.every((r) => r.includes(type)),
              )
            : [],
        ),
      )
      .catch((e) => {
        if (e.name !== "AbortError")
          setFeedback({
            severity: "info",
            message: "No hay plantillas disponibles para esta selección.",
          });
      });
    return () => ctrl.abort();
  }, [selected]);
  const send = async (payload) => {
    setSending(true);
    setFeedback(undefined);
    try {
      for (const deviceId of selected)
        await sendCommand({ ...payload, deviceId });
      toast("Comando enviado. Pendiente de confirmación del GPS.");
      setFeedback({
        severity: "success",
        message: "Comando enviado. Pendiente de confirmación del GPS.",
      });
    } catch (e) {
      toast(e.message, "error");
      setFeedback({ severity: "error", message: e.message });
    } finally {
      setSending(false);
    }
  };
  return (
    <Box sx={{ p: { xs: 2, md: 5 } }}>
      <PageHeader
        title="Comandos"
        subtitle="Controla tu flota con acciones verificadas y trazables."
      />
      {feedback && (
        <Alert severity={feedback.severity} sx={{ mb: 2 }}>
          {feedback.message}
        </Alert>
      )}
      {!list.length ? (
        <EmptyState
          title="Sin vehículos disponibles"
          subtitle="Asigna un vehículo para comenzar."
        />
      ) : (
        <Box
          data-testid="commands-layout"
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "1fr",
              md: "minmax(280px, 3fr) minmax(0,7fr)",
            },
            gap: 2,
          }}
        >
          <Paper sx={{ p: 2 }}>
            <DeviceList
              devices={list}
              activeId={active}
              selectedIds={selected}
              onSelect={(id) => {
                setActive(id);
                setSelected([id]);
              }}
              onToggle={(id) =>
                setSelected((v) =>
                  v.includes(id) ? v.filter((i) => i !== id) : [...v, id],
                )
              }
              position={positions[active]}
            />
          </Paper>
          <Paper sx={{ p: 3, overflow: "auto" }}>
            <CommandSender
              types={types}
              devices={selected.map((id) => devices[id])}
              admin={isAdmin}
              textEnabled={textEnabled}
              disabled={
                sending ||
                user.readonly ||
                user.limitCommands ||
                selected.some((id) => devices[id].disabled)
              }
              onSend={send}
            />
            <Typography variant="h6" sx={{ mt: 4, mb: 2 }}>
              Historial
            </Typography>
            <CommandHistory deviceId={active} version={version} />
          </Paper>
        </Box>
      )}
    </Box>
  );
}

import PageHeader from "../common/components/v2/PageHeader";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Paper,
  Stack,
  Tab,
  Tabs,
} from "@mui/material";
import fetchOrThrow from "../common/util/fetchOrThrow";
import VehicleList from "./components/VehicleList";
import SystemAlerts, { eventTypes } from "./components/SystemAlerts";
import ConfigPanel from "./components/ConfigPanel";
import WhatsAppSettings from "./components/WhatsAppSettings";
import EventHistory from "./components/EventHistory";
import EmergencyCallSettings from "./components/EmergencyCallSettings";
import useCurrentRole from "../common/auth/useCurrentRole";

export default function NotificationsPage() {
  const { role } = useCurrentRole();
  const devices = useSelector((s) => s.devices.items),
    groups = useSelector((s) => s.groups.items),
    user = useSelector((s) => s.session.user);
  const list = useMemo(() => Object.values(devices), [devices]);
  const [active, setActive] = useState(),
    [selected, setSelected] = useState([]),
    [multiple, setMultiple] = useState(false),
    [tab, setTab] = useState(0),
    [values, setValues] = useState({}),
    [saved, setSaved] = useState({}),
    [loading, setLoading] = useState(true),
    [saving, setSaving] = useState(false),
    [feedback, setFeedback] = useState();
  const dirty = JSON.stringify(values) !== JSON.stringify(saved);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { matrix: m } = await (
        await fetchOrThrow("/api/notification-preferences")
      ).json();
      setValues(m);
      setSaved(m);
    } catch {
      setFeedback({
        severity: "error",
        message: "No se pudo cargar la configuración",
      });
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (!active && list.length) setActive(list[0].id);
  }, [active, list]);
  const select = (id) => {
    if (dirty && !window.confirm("Hay cambios sin guardar. ¿Descartarlos?"))
      return;
    setValues(saved);
    setActive(id);
    if (!multiple) setSelected([id]);
  };
  const toggle = (type) => {
    const targets = multiple ? selected : [active];
    setValues((current) => {
      const next = { ...current },
        enabled = !current[active]?.[type];
      for (const target of targets)
        next[target] = { ...current[target], [type]: enabled };
      return next;
    });
  };
  const save = async () => {
    const targets = multiple ? selected : [active];
    if (!targets.length) return;
    setSaving(true);
    setFeedback(undefined);
    try {
      const response = await fetchOrThrow("/api/notification-preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          devices: targets.map((deviceId) => ({
            deviceId,
            events: eventTypes.filter((t) => values[deviceId]?.[t]),
          })),
        }),
      });
      const { matrix: verified } = await response.json();
      for (const d of targets)
        for (const type of eventTypes)
          if (Boolean(verified[d]?.[type]) !== Boolean(values[d]?.[type]))
            throw new Error(
              "La verificación de los cambios no coincide. Actualiza antes de reintentar.",
            );
      setSaved(verified);
      setValues(verified);
      setFeedback({
        severity: "success",
        message: "Configuración guardada y verificada",
      });
    } catch (e) {
      setFeedback({
        severity: "error",
        message: `No se pudo guardar: ${e.message}`,
      });
    } finally {
      setSaving(false);
    }
  };
  return (
    <Box sx={{ p: { xs: 2, md: 5 } }}>
      <PageHeader
        title="Notificaciones"
        subtitle="Alertas y comunicación de tu flota, en un solo lugar"
      />
      {feedback && (
        <Alert severity={feedback.severity} sx={{ mb: 2 }}>
          {feedback.message}
        </Alert>
      )}
      {loading ? (
        <CircularProgress />
      ) : !list.length ? (
        <Alert severity="info">Sin vehículos disponibles.</Alert>
      ) : (
        <Box
          data-testid="notifications-layout"
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "1fr",
              md: "minmax(280px, 2fr) minmax(0,3fr)",
            },
            gap: 2,
          }}
        >
          <Paper sx={{ p: 2 }}>
            <Button
              onClick={() => {
                setMultiple((v) => !v);
                setSelected(active ? [active] : []);
              }}
            >
              {multiple
                ? "Selección individual"
                : "Selección múltiple / Configuración en lote"}
            </Button>
            <VehicleList
              devices={list}
              groups={groups}
              activeId={active}
              selectedIds={selected}
              multiple={multiple}
              onSelect={select}
              onToggle={(id) =>
                setSelected((v) =>
                  v.includes(id) ? v.filter((i) => i !== id) : [...v, id],
                )
              }
            />
          </Paper>
          <Paper>
            <ConfigPanel name={devices[active]?.name}>
              <Tabs
                value={tab}
                onChange={(_e, v) => {
                  if (
                    dirty &&
                    !window.confirm("¿Descartar cambios sin guardar?")
                  )
                    return;
                  setValues(saved);
                  setTab(v);
                }}
                variant="scrollable"
              >
                <Tab label="Alertas del sistema" />
                <Tab label="WhatsApp" />
                {role === "MANAGER" && <Tab label="Llamada de Emergencia" />}
                <Tab label="Historial de eventos" />
              </Tabs>
              {tab === 0 && (
                <>
                  <Alert severity="info" sx={{ m: 2 }}>
                    Las alertas del sistema se entregan por web y push. WhatsApp
                    se activa y configura por separado en su pestaña; respeta su
                    vigencia y selección de vehículos.
                  </Alert>
                  <Stack direction="row" gap={1} sx={{ m: 2 }}>
                    <Button
                      disabled={user.readonly || saving}
                      onClick={() =>
                        setValues((current) => {
                          const next = { ...current };
                          for (const d of multiple ? selected : [active])
                            next[d] = Object.fromEntries(
                              eventTypes.map((t) => [t, true]),
                            );
                          return next;
                        })
                      }
                    >
                      Seleccionar todas
                    </Button>
                    <Button
                      disabled={user.readonly || saving}
                      onClick={() =>
                        setValues((current) => {
                          const next = { ...current };
                          for (const d of multiple ? selected : [active])
                            next[d] = {};
                          return next;
                        })
                      }
                    >
                      Ninguna
                    </Button>
                  </Stack>
                  <SystemAlerts
                    value={values[active]}
                    onChange={toggle}
                    disabled={user.readonly || saving}
                  />
                  <Box sx={{ mt: 3, display: "flex", gap: 2 }}>
                    <Button
                      variant="contained"
                      disabled={
                        user.readonly ||
                        saving ||
                        (multiple && !selected.length)
                      }
                      onClick={save}
                    >
                      GUARDAR CONFIGURACIÓN
                    </Button>
                    <Button disabled={saving} onClick={() => setValues(saved)}>
                      Cancelar
                    </Button>
                  </Box>
                </>
              )}
              {tab === 1 && <WhatsAppSettings />}
              {role === "MANAGER" && tab === 2 && (
                <EmergencyCallSettings
                  deviceId={active}
                  selectedIds={selected}
                  multiple={multiple}
                  readOnly={user.readonly}
                />
              )}
              {tab === (role === "MANAGER" ? 3 : 2) && (
                <EventHistory deviceId={active} />
              )}
            </ConfigPanel>
          </Paper>
        </Box>
      )}
    </Box>
  );
}

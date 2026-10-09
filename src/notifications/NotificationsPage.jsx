import PageHeader from "../common/components/v2/PageHeader";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Paper,
  Tab,
  Tabs,
} from "@mui/material";
import fetchOrThrow from "../common/util/fetchOrThrow";
import VehicleList from "./components/VehicleList";
import SystemAlerts, { eventTypes } from "./components/SystemAlerts";
import ConfigPanel from "./components/ConfigPanel";
import WhatsAppSettings from "./components/WhatsAppSettings";
import EventHistory from "./components/EventHistory";

const ids = (value) => {
  try {
    return (Array.isArray(value) ? value : JSON.parse(value || "[]"))
      .map(Number)
      .filter(Number.isFinite);
  } catch {
    return [];
  }
};
const matrix = (notifications) => {
  const result = {};
  for (const n of notifications)
    if (n.attributes?.vigilateh === "true")
      for (const d of ids(n.attributes.deviceIds)) {
        result[d] ||= {};
        result[d][n.type] = true;
      }
  return result;
};
export default function NotificationsPage() {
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
      const n = await (await fetchOrThrow("/api/notifications")).json();
      const m = matrix(n);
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
      let all = await (await fetchOrThrow("/api/notifications")).json();
      for (const type of eventTypes) {
        const touched = targets.filter(
          (d) => Boolean(values[d]?.[type]) !== Boolean(saved[d]?.[type]),
        );
        if (!touched.length) continue;
        let n = all
          .filter((v) => v.type === type && v.attributes?.vigilateh === "true")
          .sort((a, b) => a.id - b.id)[0];
        if (n)
          n = await (await fetchOrThrow("/api/notifications/" + n.id)).json();
        const next = new Set(ids(n?.attributes?.deviceIds));
        for (const d of touched) {
          if (values[d]?.[type]) next.add(d);
          else next.delete(d);
        }
        if (!n && !next.size) continue;
        if (!n) {
          n = await (
            await fetchOrThrow("/api/notifications", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                type,
                always: false,
                notificators: "web",
                attributes: { vigilateh: "true", deviceIds: [...next] },
              }),
            })
          ).json();
          all = [...all, n];
        } else
          await fetchOrThrow("/api/notifications/" + n.id, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...n,
              attributes: { ...n.attributes, deviceIds: [...next] },
            }),
          });
        for (const d of touched)
          try {
            await fetchOrThrow("/api/permissions", {
              method: values[d]?.[type] ? "POST" : "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ deviceId: d, notificationId: n.id }),
            });
          } catch (e) {
            if (![400, 404, 409].includes(e.status)) throw e;
          }
      }
      const verified = matrix(
        await (await fetchOrThrow("/api/notifications")).json(),
      );
      for (const d of targets)
        for (const type of eventTypes)
          if (Boolean(verified[d]?.[type]) !== Boolean(values[d]?.[type]))
            throw new Error("Verification failed");
      setSaved(verified);
      setValues(verified);
      setFeedback({
        severity: "success",
        message: "Configuración guardada y verificada",
      });
    } catch {
      setFeedback({
        severity: "error",
        message:
          "No se pudo guardar. Revisa la configuración antes de reintentar.",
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
                <Tab label="Historial de eventos" />
              </Tabs>
              {tab === 0 && (
                <>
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
              {tab === 2 && <EventHistory deviceId={active} />}
            </ConfigPanel>
          </Paper>
        </Box>
      )}
    </Box>
  );
}

import { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import Modal from "../common/components/v2/Modal";
import VehicleIcon3D from "../common/components/VehicleIcon3D";
import { api } from "../settings/v2/api";
import { mirrorShareEvent } from "./share";
import MirrorHistory from "./MirrorHistory";

export default function MirrorShareModal() {
  const devices = useSelector((s) => Object.values(s.devices.items));
  const groups = useSelector((s) => Object.values(s.groups.items));
  const [selection, setSelection] = useState(null);
  useEffect(() => {
    const show = (e) => setSelection(e.detail || []);
    window.addEventListener(mirrorShareEvent, show);
    return () => window.removeEventListener(mirrorShareEvent, show);
  }, []);
  return (
    selection && (
      <MirrorForm
        initial={selection}
        devices={devices}
        groups={groups}
        onClose={() => setSelection(null)}
      />
    )
  );
}
function MirrorForm({ initial, devices, groups, onClose }) {
  const [name, setName] = useState("");
  const [vehicleIds, setVehicleIds] = useState(initial);
  const [groupIds, setGroupIds] = useState([]);
  const [scope, setScope] = useState("vehicles");
  const [hours, setHours] = useState("2");
  const [custom, setCustom] = useState("");
  const [permissions, setPermissions] = useState({
    readonly: true,
    showHistory: false,
    showEvents: false,
  });
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const toggle = (setter, values, id) =>
    setter(
      values.includes(id) ? values.filter((v) => v !== id) : [...values, id],
    );
  const generate = async () => {
    setBusy(true);
    setError("");
    try {
      const date =
        hours === "custom"
          ? new Date(custom)
          : new Date(Date.now() + Number(hours) * 3600000);
      if (!Number.isFinite(date.getTime()) || date <= new Date())
        throw new Error("Selecciona una vigencia futura.");
      setResult(
        await api("/api/mirror/create", {
          referenceName: name,
          vehicleIds,
          groupIds,
          expiresAt: date.toISOString(),
          permissions,
        }),
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={busy ? undefined : onClose}
      title="Cuentas Espejo y Enlaces Temporales"
      size="xl"
      footer={
        <>
          <Button disabled={busy} onClick={onClose}>
            Cerrar
          </Button>
          <Button
            variant="contained"
            disabled={
              busy || !name.trim() || (!vehicleIds.length && !groupIds.length)
            }
            onClick={generate}
          >
            {busy ? "Generando…" : "Generar enlace"}
          </Button>
        </>
      }
    >
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "minmax(0,1fr)",
            lg: "minmax(0,1fr) minmax(0,1.2fr)",
          },
          gap: 4,
        }}
      >
        <Stack spacing={2}>
          <Typography variant="h3">Crear Nuevo Enlace Espejo</Typography>
          <Typography color="text.secondary">
            Permite a terceros rastrear vehículos en tiempo real sin necesidad
            de crear un usuario permanente.
          </Typography>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label="Nombre de referencia / Cliente"
            value={name}
            onChange={(e) => setName(e.target.value)}
            inputProps={{ maxLength: 160 }}
          />
          <Tabs
            value={scope}
            onChange={(_e, v) => setScope(v)}
            variant="fullWidth"
          >
            <Tab value="groups" label="Seleccionar por Grupo" />
            <Tab value="vehicles" label="Seleccionar por Vehículo" />
          </Tabs>
          <Box sx={{ maxHeight: 200, overflow: "auto" }}>
            {(scope === "vehicles" ? devices : groups).map((item) => (
              <FormControlLabel
                key={item.id}
                sx={{ display: "flex" }}
                control={
                  <Checkbox
                    checked={(scope === "vehicles"
                      ? vehicleIds
                      : groupIds
                    ).includes(item.id)}
                    onChange={() =>
                      toggle(
                        scope === "vehicles" ? setVehicleIds : setGroupIds,
                        scope === "vehicles" ? vehicleIds : groupIds,
                        item.id,
                      )
                    }
                  />
                }
                label={
                  <Stack direction="row" spacing={1} alignItems="center">
                    {scope === "vehicles" && (
                      <VehicleIcon3D
                        type={item.attributes?.vehicleType || item.category}
                        color={item.attributes?.vehicleColor}
                        size={32}
                      />
                    )}
                    <span>{item.name}</span>
                  </Stack>
                }
              />
            ))}
            {(scope === "vehicles" ? devices : groups).length === 0 && (
              <Typography>No hay elementos disponibles.</Typography>
            )}
          </Box>
          <Typography variant="h3">Tiempo de Vigencia</Typography>
          <RadioGroup
            row
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          >
            {[
              ["2", "2 horas"],
              ["12", "12 horas"],
              ["24", "24 horas"],
              ["72", "3 días"],
              ["168", "7 días"],
              ["custom", "Personalizado"],
            ].map(([value, label]) => (
              <FormControlLabel
                key={value}
                value={value}
                control={<Radio />}
                label={label}
              />
            ))}
          </RadioGroup>
          {hours === "custom" && (
            <TextField
              label="Vence el"
              type="datetime-local"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
            />
          )}
          <Typography variant="h3">Autorización &amp; Permisos</Typography>
          {[
            ["readonly", "Solo lectura (recomendado)"],
            ["showHistory", "Mostrar historial de ruta"],
            ["showEvents", "Mostrar eventos/alertas"],
          ].map(([key, label]) => (
            <FormControlLabel
              key={key}
              label={label}
              control={
                <Checkbox
                  checked={permissions[key]}
                  disabled={key === "readonly"}
                  onChange={(e) =>
                    setPermissions({ ...permissions, [key]: e.target.checked })
                  }
                />
              }
            />
          ))}
          <Typography variant="caption">
            Los enlaces espejo nunca permiten comandos ni cambios en vehículos.
          </Typography>
          {result && (
            <Alert severity="success">
              <Stack spacing={1}>
                <Typography
                  data-sensitive="mirror-url"
                  sx={{ overflowWrap: "anywhere" }}
                >
                  {result.url}
                </Typography>
                <Stack direction="row" spacing={1} flexWrap="wrap">
                  <Button
                    onClick={() =>
                      navigator.clipboard
                        .writeText(result.url)
                        .catch(() =>
                          setError(
                            "No se pudo copiar. Selecciona y copia el enlace.",
                          ),
                        )
                    }
                  >
                    Copiar Link
                  </Button>
                  <Button
                    component="a"
                    target="_blank"
                    rel="noopener noreferrer"
                    href={
                      "https://wa.me/?text=" + encodeURIComponent(result.url)
                    }
                  >
                    WhatsApp
                  </Button>
                  <Button
                    component="a"
                    target="_blank"
                    rel="noopener noreferrer"
                    href={result.url}
                  >
                    Ver como cliente
                  </Button>
                </Stack>
              </Stack>
            </Alert>
          )}
        </Stack>
        <MirrorHistory version={result?.id} />
      </Box>
    </Modal>
  );
}

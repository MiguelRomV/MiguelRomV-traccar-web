import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  Alert,
  Button,
  MenuItem,
  Slider,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import Modal from "../../common/components/v2/Modal";
import VehicleIcon3D from "../../common/components/VehicleIcon3D";
import { getUserRole } from "../../common/auth/roles";
import { devicesActions } from "../../store";
import {
  vehicleTypes,
  vehicleColors,
  normalizeVehicleType,
  normalizeVehicleColor,
  normalizeVehicleSize,
} from "../../map/core/vehicleIcons";
import { vehicleLabels } from "./DevicesPage";
import { api } from "./api";
const eventName = "vigilateh:manager-vehicle";
export const openManagerVehicleEditor = (id) =>
  window.dispatchEvent(new CustomEvent(eventName, { detail: id }));
export default function ManagerVehicleModal() {
  const user = useSelector((s) => s.session.user),
    dispatch = useDispatch(),
    [id, setId] = useState(null),
    [form, setForm] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const show = (e) => {
      if (getUserRole(user) === "MANAGER") setId(Number(e.detail));
    };
    window.addEventListener(eventName, show);
    return () => window.removeEventListener(eventName, show);
  }, [user]);
  useEffect(() => {
    let active = true;
    setForm(null);
    setError("");
    if (id)
      api(`/api/manager/devices/${id}`)
        .then(({ device }) => {
          if (active)
            setForm({
              name: device.name,
              vehicleType: normalizeVehicleType(device.attributes?.vehicleType),
              vehicleColor: normalizeVehicleColor(
                device.attributes?.vehicleColor,
              ),
              vehicleSize: normalizeVehicleSize(device.attributes?.vehicleSize),
              notes: device.attributes?.notes || "",
            });
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    return () => {
      active = false;
    };
  }, [id]);
  if (getUserRole(user) !== "MANAGER") return null;
  const change = (key, value) =>
    setForm((current) => ({ ...current, [key]: value }));
  return (
    <Modal
      open={Boolean(id)}
      title="Editar vehículo (Manager)"
      onClose={() => {
        if (!busy) setId(null);
      }}
      actions={
        <>
          <Button disabled={busy} onClick={() => setId(null)}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            disabled={!form?.name.trim() || busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                const result = await api(
                  `/api/manager/devices/${id}`,
                  form,
                  "PATCH",
                );
                dispatch(devicesActions.update([result.device]));
                setId(null);
              } catch (e) {
                setError(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Guardar
          </Button>
        </>
      }
    >
      {error && <Alert severity="error">{error}</Alert>}
      {!form ? (
        <Typography>Cargando vehículo…</Typography>
      ) : (
        <Stack gap={2}>
          <TextField
            label="Nombre del vehículo"
            value={form.name}
            onChange={(e) => change("name", e.target.value)}
            slotProps={{ htmlInput: { maxLength: 128 } }}
          />
          <TextField
            select
            label="Tipo de vehículo"
            value={form.vehicleType}
            onChange={(e) => change("vehicleType", e.target.value)}
          >
            {vehicleTypes.map((type) => (
              <MenuItem key={type} value={type}>
                {vehicleLabels[type] || type}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            label="Color del icono"
            value={form.vehicleColor}
            onChange={(e) => change("vehicleColor", e.target.value)}
          >
            {vehicleColors.map((color) => (
              <MenuItem key={color} value={color}>
                <span
                  aria-hidden
                  style={{
                    display: "inline-block",
                    width: 16,
                    height: 16,
                    borderRadius: 8,
                    background: color,
                    border: "1px solid #ccc",
                    marginRight: 8,
                  }}
                />
                {color}
              </MenuItem>
            ))}
          </TextField>
          <Typography id="manager-vehicle-size">
            Tamaño del icono: {form.vehicleSize.toFixed(2)}×
          </Typography>
          <Slider
            aria-labelledby="manager-vehicle-size"
            min={0.5}
            max={1.5}
            step={0.25}
            marks
            value={form.vehicleSize}
            onChange={(_, value) => change("vehicleSize", value)}
          />
          <VehicleIcon3D
            type={form.vehicleType}
            color={form.vehicleColor}
            size={72 * form.vehicleSize}
          />
          <TextField
            label="Notas"
            multiline
            minRows={3}
            value={form.notes}
            onChange={(e) => change("notes", e.target.value)}
            helperText={`${form.notes.length}/500`}
            slotProps={{ htmlInput: { maxLength: 500 } }}
          />
        </Stack>
      )}
    </Modal>
  );
}

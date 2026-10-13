import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  FormControlLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Slider,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import Modal from "../../common/components/v2/Modal";
import {
  vehicleColors,
  vehicleDataUrl,
  vehicleSizes,
  vehicleTypes,
} from "../../map/core/vehicleIcons";
import useCurrentRole from "../../common/auth/useCurrentRole";

const initial = {
  name: "",
  uniqueId: "",
  category: "sedan",
  color: vehicleColors[0],
  iconSize: 1,
  phone: "",
  model: "",
  mobileDevice: false,
  assignedUserId: "",
  groupId: "",
  tenantId: "",
  notes: "",
};
const messages = {
  duplicate_unique_id: "Ya existe un dispositivo con ese IMEI",
  invalid_unique_id:
    "El identificador debe tener entre 8 y 20 caracteres alfanuméricos.",
  invalid_mobile_unique_id:
    "Escribe un Android ID de 16 caracteres hexadecimales.",
  user_mobile_device_already_registered:
    "Este usuario ya tiene un celular registrado.",
  user_outside_manager_scope: "Solo puedes asignar usuarios que gestionas.",
  group_outside_tenant: "El grupo no pertenece a esta empresa.",
  tenant_access_denied: "No puedes asignar dispositivos de otra empresa.",
};
async function request(path, body) {
  const response = await fetch(path, {
    credentials: "include",
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      result.error === "quota_devices_exceeded"
        ? `Límite de dispositivos alcanzado (${result.used}/${result.max}). Contacta a tu proveedor.`
        : messages[result.error] ||
            result.error ||
            "No se pudo completar la operación.",
    );
  return result;
}
export default function DeviceCreateModal({
  open,
  onClose,
  onCreated,
  labels,
}) {
  const { isSuperAdmin } = useCurrentRole();
  const [form, setForm] = useState(initial),
    [options, setOptions] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [uniqueError, setUniqueError] = useState("");
  const checkIdRef = useRef(0);
  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    checkIdRef.current += 1;
    setForm(initial);
    setOptions(null);
    setError("");
    setUniqueError("");
    request("/api/admin/devices/options")
      .then((value) => {
        if (active) {
          setOptions(value);
          setForm({ ...initial, tenantId: value.tenantId });
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
      checkIdRef.current += 1;
    };
  }, [open]);
  const change = (field, value) =>
    setForm((current) => ({ ...current, [field]: value }));
  const uniqueId = form.mobileDevice
    ? `android-${form.uniqueId.replace(/^android-/i, "").toLowerCase()}`
    : form.uniqueId.trim();
  const validId = form.mobileDevice
    ? /^android-[0-9a-f]{16}$/.test(uniqueId)
    : /^[a-zA-Z0-9]{8,20}$/.test(uniqueId);
  const checkUnique = async () => {
    const generation = ++checkIdRef.current;
    if (!validId) {
      setUniqueError(
        form.mobileDevice
          ? "Escribe los 16 caracteres del Android ID."
          : "Usa entre 8 y 20 caracteres alfanuméricos.",
      );
      return false;
    }
    try {
      const result = await request(
        `/api/admin/devices/check-uniqueid?uniqueId=${encodeURIComponent(uniqueId)}`,
      );
      if (generation !== checkIdRef.current) return false;
      setUniqueError(result.exists ? messages.duplicate_unique_id : "");
      return !result.exists;
    } catch (e) {
      if (generation === checkIdRef.current) setUniqueError(e.message);
      return false;
    }
  };
  const submit = async (event) => {
    event.preventDefault();
    if (!options || busy) return;
    setBusy(true);
    setError("");
    try {
      if (!(await checkUnique())) return;
      const quota = await request(
        `/api/admin/tenant/quota${isSuperAdmin ? `?tenantId=${form.tenantId}` : ""}`,
      );
      if (quota.used_devices >= quota.max_devices)
        throw new Error(
          `Límite de dispositivos alcanzado (${quota.used_devices}/${quota.max_devices}). Contacta a tu proveedor.`,
        );
      const result = await request("/api/admin/devices", {
        ...form,
        uniqueId,
        assignedUserId: form.assignedUserId || undefined,
        groupId: form.groupId || undefined,
      });
      await onCreated(result.device);
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const groups =
    options?.groups.filter(
      (group) => Number(group.tenant_id) === Number(form.tenantId),
    ) || [];
  const users =
    options?.users.filter(
      (user) =>
        !isSuperAdmin || Number(user.tenant_id) === Number(form.tenantId),
    ) || [];
  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      title="Nuevo dispositivo"
      size="md"
      actions={
        <>
          <Button disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            type="submit"
            form="new-device-form"
            disabled={busy || !options}
          >
            {busy ? "Creando…" : "Crear dispositivo"}
          </Button>
        </>
      }
    >
      <Stack
        component="form"
        id="new-device-form"
        spacing={2}
        sx={{ pt: 1 }}
        onSubmit={submit}
      >
        {error && <Alert severity="error">{error}</Alert>}
        {!options && !error && <Typography>Cargando opciones…</Typography>}
        <TextField
          autoFocus
          required
          label="Nombre del vehículo"
          value={form.name}
          onChange={(e) => change("name", e.target.value)}
          inputProps={{ maxLength: 60 }}
          disabled={busy}
        />
        <RadioGroup
          row
          aria-label="Tipo de dispositivo"
          value={form.mobileDevice ? "mobile" : "gps"}
          onChange={(_, value) => {
            checkIdRef.current += 1;
            setUniqueError("");
            setForm((current) => ({
              ...current,
              mobileDevice: value === "mobile",
              uniqueId: "",
            }));
          }}
        >
          <FormControlLabel
            value="gps"
            control={<Radio disabled={busy} />}
            label="GPS físico"
          />
          <FormControlLabel
            value="mobile"
            control={<Radio disabled={busy} />}
            label="Celular rastreado"
          />
        </RadioGroup>
        <TextField
          required
          label={
            form.mobileDevice ? "Android ID del celular" : "IMEI / UniqueId"
          }
          value={form.uniqueId}
          onChange={(e) => {
            checkIdRef.current += 1;
            setUniqueError("");
            change("uniqueId", e.target.value);
          }}
          onBlur={checkUnique}
          error={Boolean(uniqueError)}
          helperText={
            uniqueError ||
            (form.mobileDevice
              ? "16 caracteres. Se guardará con el prefijo android-."
              : "8 a 20 caracteres alfanuméricos.")
          }
          inputProps={{ maxLength: form.mobileDevice ? 24 : 20 }}
          disabled={busy}
        />
        {isSuperAdmin && (
          <TextField
            select
            label="Empresa"
            value={form.tenantId || ""}
            onChange={(e) =>
              setForm((current) => ({
                ...current,
                tenantId: e.target.value,
                assignedUserId: "",
                groupId: "",
              }))
            }
            disabled={busy || !options}
          >
            {(options?.tenants || []).map((tenant) => (
              <MenuItem key={tenant.id} value={tenant.id}>
                {tenant.name}
              </MenuItem>
            ))}
          </TextField>
        )}
        <TextField
          required
          select
          label="Tipo de vehículo"
          value={form.category}
          onChange={(e) => change("category", e.target.value)}
          disabled={busy}
        >
          {vehicleTypes.map((type) => (
            <MenuItem key={type} value={type}>
              {labels[type]}
            </MenuItem>
          ))}
        </TextField>
        <Typography component="h3" variant="subtitle2">
          Color
        </Typography>
        <Box
          role="radiogroup"
          aria-label="Color del vehículo"
          sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}
        >
          {vehicleColors.map((color) => (
            <Box
              component="button"
              type="button"
              role="radio"
              aria-checked={form.color === color}
              aria-label={color}
              key={color}
              disabled={busy}
              onClick={() => change("color", color)}
              sx={{
                width: 36,
                height: 36,
                bgcolor: color,
                borderRadius: "50%",
                border: "3px solid",
                borderColor: form.color === color ? "primary.main" : "divider",
                outline: form.color === color ? "2px solid #78909C" : "none",
                cursor: "pointer",
              }}
            />
          ))}
        </Box>
        <Box
          component="img"
          alt="Vista previa del vehículo"
          src={vehicleDataUrl(form.category, form.color)}
          sx={{
            width: 80 * form.iconSize,
            height: 80 * form.iconSize,
            alignSelf: "center",
          }}
        />
        <Typography id="new-device-size">
          Tamaño del icono: {form.iconSize.toFixed(2).replace(/0$/, "")}×
        </Typography>
        <Box sx={{ px: 2 }}>
          <Slider
            aria-labelledby="new-device-size"
            min={0}
            max={4}
            step={1}
            marks={vehicleSizes.map((size, index) => ({
              value: index,
              label: `${size}×`,
            }))}
            value={vehicleSizes.indexOf(form.iconSize)}
            onChange={(_, index) => change("iconSize", vehicleSizes[index])}
            disabled={busy}
          />
        </Box>
        <TextField
          label="Teléfono / chip del GPS"
          value={form.phone}
          onChange={(e) => change("phone", e.target.value)}
          inputProps={{
            maxLength: 16,
            pattern: "\\+[1-9][0-9]{7,14}",
            inputMode: "tel",
          }}
          helperText="Opcional. Formato internacional con +."
          disabled={busy}
        />
        <TextField
          label="Modelo del GPS"
          value={form.model}
          onChange={(e) => change("model", e.target.value)}
          inputProps={{ maxLength: 128 }}
          disabled={busy}
        />
        <TextField
          select
          label="Asignar a cliente/usuario"
          value={form.assignedUserId}
          onChange={(e) => change("assignedUserId", e.target.value)}
          disabled={busy || !options}
        >
          <MenuItem value="">Sin cliente (solo administración)</MenuItem>
          {users.map((user) => (
            <MenuItem key={user.id} value={user.id}>
              {user.name} · {user.email}
            </MenuItem>
          ))}
        </TextField>
        {form.mobileDevice && !form.assignedUserId && (
          <Alert severity="info">
            Sin usuario asignado se crea el dispositivo, pero no se activa el
            rastreo del celular.
          </Alert>
        )}
        {groups.length > 0 && (
          <TextField
            select
            label="Grupo"
            value={form.groupId}
            onChange={(e) => change("groupId", e.target.value)}
            disabled={busy}
          >
            <MenuItem value="">Grupo principal de la empresa</MenuItem>
            {groups.map((group) => (
              <MenuItem key={group.id} value={group.id}>
                {group.name}
              </MenuItem>
            ))}
          </TextField>
        )}
        <TextField
          label="Notas"
          multiline
          minRows={2}
          value={form.notes}
          onChange={(e) => change("notes", e.target.value)}
          inputProps={{ maxLength: 500 }}
          disabled={busy}
        />
      </Stack>
    </Modal>
  );
}

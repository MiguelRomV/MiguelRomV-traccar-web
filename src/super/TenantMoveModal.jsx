import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { Alert, Button, MenuItem, Stack, TextField } from "@mui/material";
import Modal from "../common/components/v2/Modal";
import { useToast } from "../common/components/v2/Toast";
import { devicesActions } from "../store";
import { api } from "../settings/v2/api";

export default function TenantMoveModal({
  entity,
  kind = "device",
  onClose,
  onMoved,
}) {
  const [tenants, setTenants] = useState([]),
    [target, setTarget] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const dispatch = useDispatch(),
    toast = useToast();
  const source = Number(entity?.tenant_id || entity?.attributes?.tenant_id);
  useEffect(() => {
    if (!entity) return undefined;
    let active = true;
    setTarget("");
    setError("");
    setTenants([]);
    api("/api/super/tenants")
      .then((value) => {
        if (active) setTenants(value.items);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [entity]);
  const move = async () => {
    setBusy(true);
    setError("");
    try {
      const value = await api(
        `/api/super/${kind === "user" ? "users" : "devices"}/${entity.id}/move-tenant`,
        { targetTenantId: Number(target) },
      );
      if (value.device) dispatch(devicesActions.update([value.device]));
      if (value.devices?.length) dispatch(devicesActions.update(value.devices));
      toast(
        kind === "user"
          ? "Usuario y dispositivos movidos"
          : "Dispositivo movido",
      );
      onMoved?.(value);
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={Boolean(entity)}
      onClose={busy ? undefined : onClose}
      title={
        kind === "user"
          ? "Mover usuario a otra empresa"
          : "Mover dispositivo a otra empresa"
      }
      actions={
        <>
          <Button disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="contained" disabled={busy || !target} onClick={move}>
            {busy ? "Moviendo…" : "Mover"}
          </Button>
        </>
      }
    >
      <Stack spacing={2} sx={{ pt: 1 }}>
        {error && <Alert severity="error">{error}</Alert>}
        <TextField
          label={kind === "user" ? "Usuario" : "Dispositivo"}
          value={entity?.name || ""}
          slotProps={{ input: { readOnly: true } }}
        />
        <TextField
          label="Empresa actual"
          value={
            tenants.find((t) => t.id === source)?.name ||
            entity?.tenant_name ||
            "Consultando…"
          }
          slotProps={{ input: { readOnly: true } }}
        />
        <TextField
          select
          label="Empresa destino"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          disabled={busy}
        >
          <MenuItem value="">Selecciona una empresa</MenuItem>
          {tenants
            .filter((t) => t.id !== source && t.status === "active")
            .map((t) => (
              <MenuItem key={t.id} value={t.id}>
                {t.name}
              </MenuItem>
            ))}
        </TextField>
        <Alert severity="warning">
          {kind === "user"
            ? "El usuario y sus dispositivos cambiarán de empresa. Los dispositivos compartidos dejarán de estar disponibles para los demás usuarios de origen. Sus enlaces espejo se revocarán."
            : "El dispositivo cambiará de dueño. Su historial se conserva. Los permisos y enlaces espejo anteriores se revocarán."}
        </Alert>
        {kind === "device" && entity?.attributes?.mobileDevice === true && (
          <Alert severity="info">
            El celular perderá su asignación anterior y se detendrá el rastreo.
            Debe registrarse para un usuario de la empresa destino.
          </Alert>
        )}
      </Stack>
    </Modal>
  );
}

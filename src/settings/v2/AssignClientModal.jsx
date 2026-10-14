import { useEffect, useState } from "react";
import { Alert, Button, MenuItem, Stack, TextField } from "@mui/material";
import Modal from "../../common/components/v2/Modal";
import { api } from "./api";
import { useToast } from "../../common/components/v2/Toast";
export default function AssignClientModal({ device, onClose, onSaved }) {
  const [users, setUsers] = useState([]),
    [uid, setUid] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const toast = useToast();
  useEffect(() => {
    if (!device) return undefined;
    let active = true;
    setUid("");
    setError("");
    if (!device.attributes?.tenant_id && !device.attributes?.tenantId) {
      setError("Primero asigna el dispositivo a una empresa.");
      return undefined;
    }
    api("/api/admin/devices/options")
      .then((v) => {
        if (active)
          setUsers(
            v.users.filter(
              (u) =>
                Number(u.tenant_id) ===
                Number(
                  device.attributes?.tenant_id || device.attributes?.tenantId,
                ),
            ),
          );
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [device]);
  const save = async () => {
    setBusy(true);
    try {
      await api(`/api/admin/devices/${device.id}/assign-client`, {
        userId: uid ? Number(uid) : null,
      });
      toast("Cliente asignado");
      onSaved?.();
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={Boolean(device)}
      onClose={busy ? undefined : onClose}
      title="Asignar a otro cliente"
      actions={
        <>
          <Button disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="contained" disabled={busy || !uid} onClick={save}>
            Guardar
          </Button>
        </>
      }
    >
      <Stack spacing={2}>
        {error && <Alert severity="error">{error}</Alert>}
        <TextField
          label="Dispositivo"
          value={device?.name || ""}
          slotProps={{ input: { readOnly: true } }}
        />
        <TextField
          select
          label="Cliente destino"
          value={uid}
          onChange={(e) => {
            setUid(e.target.value);
            setError("");
          }}
        >
          <MenuItem value="">Selecciona un cliente</MenuItem>
          {users.map((u) => (
            <MenuItem key={u.id} value={u.id}>
              {u.name}
            </MenuItem>
          ))}
        </TextField>
        <Alert severity="warning">
          El historial se conserva. Se retiran las asignaciones de cliente
          anteriores y sus enlaces espejo; la empresa mantiene el control.
        </Alert>
      </Stack>
    </Modal>
  );
}

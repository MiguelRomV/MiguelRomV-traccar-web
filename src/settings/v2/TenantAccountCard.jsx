import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import Card from "../../common/components/v2/Card";
import SectionTitle from "../../common/components/v2/SectionTitle";
import { useToast } from "../../common/components/v2/Toast";
import { api } from "./api";

export default function TenantAccountCard() {
  const [tenant, setTenant] = useState(null);
  const [quota, setQuota] = useState(null);
  const [form, setForm] = useState({
    name: "",
    contact_email: "",
    contact_phone: "",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const refresh = useCallback(async () => {
    try {
      const [value, usage] = await Promise.all([
        api("/api/admin/tenant/me"),
        api("/api/admin/tenant/quota"),
      ]);
      setTenant(value.tenant);
      setForm({
        name: value.tenant.name,
        contact_email: value.tenant.contact_email || "",
        contact_phone: value.tenant.contact_phone || "",
      });
      setQuota(usage);
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const save = async () => {
    setBusy(true);
    try {
      await api("/api/admin/tenant/me", form, "PATCH");
      toast("Datos de empresa actualizados");
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <SectionTitle title="Mi empresa" />
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {tenant ? (
        <Stack spacing={2}>
          <TextField
            label="Nombre de la empresa"
            value={form.name}
            onChange={(e) => setForm((v) => ({ ...v, name: e.target.value }))}
          />
          <TextField
            label="Email de contacto"
            type="email"
            value={form.contact_email}
            onChange={(e) =>
              setForm((v) => ({ ...v, contact_email: e.target.value }))
            }
          />
          <TextField
            label="Teléfono de contacto"
            type="tel"
            value={form.contact_phone}
            onChange={(e) =>
              setForm((v) => ({ ...v, contact_phone: e.target.value }))
            }
            helperText="Formato internacional con código de país."
          />
          <Box>
            <Button
              variant="contained"
              disabled={
                busy ||
                !form.name.trim() ||
                (Boolean(form.contact_email) &&
                  !/^\S+@\S+\.\S+$/.test(form.contact_email)) ||
                (Boolean(form.contact_phone) &&
                  !/^\+?[1-9]\d{7,14}$/.test(form.contact_phone))
              }
              onClick={save}
            >
              {busy ? "Guardando…" : "Guardar empresa"}
            </Button>
          </Box>
          <SectionTitle title="Cuotas" />
          {quota &&
            [
              ["users", "Usuarios"],
              ["devices", "Vehículos"],
            ].map(([key, label]) => (
              <Box key={key}>
                <Typography variant="body2" sx={{ mb: 1 }}>
                  {label}: {quota[`used_${key}`]} de {quota[`max_${key}`]}
                </Typography>
                <LinearProgress
                  variant="determinate"
                  value={
                    quota[`max_${key}`] > 0
                      ? Math.min(
                          100,
                          (quota[`used_${key}`] / quota[`max_${key}`]) * 100,
                        )
                      : 0
                  }
                  aria-label={`Cuota de ${label.toLowerCase()}`}
                />
              </Box>
            ))}
        </Stack>
      ) : (
        !error && (
          <Typography color="text.secondary">Cargando empresa…</Typography>
        )
      )}
    </Card>
  );
}

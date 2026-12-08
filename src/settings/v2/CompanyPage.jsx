import { useEffect, useState } from "react";
import { Alert, Button, Stack, TextField, Typography } from "@mui/material";
import Card from "../../common/components/v2/Card";
import TenantWhatsappCard from "./TenantWhatsappCard";
import AuditHistoryLink from "../../super/AuditHistoryLink";
import { api } from "./api";
import { useToast } from "../../common/components/v2/Toast";
export default function CompanyPage() {
  const [data, setData] = useState(null),
    [form, setForm] = useState({}),
    [editing, setEditing] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const toast = useToast();
  useEffect(() => {
    let active = true;
    api("/api/admin/tenant/me")
      .then((v) => {
        if (active) {
          setData(v);
          setForm({
            name: v.tenant.name,
            contact_email: v.tenant.contact_email || "",
            contact_phone: v.tenant.contact_phone || "",
          });
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  const save = async () => {
    setBusy(true);
    try {
      const value = await api("/api/admin/tenant/me", form, "PATCH");
      setData((v) => ({ ...v, tenant: value.tenant }));
      setEditing(false);
      setError("");
      toast("Información actualizada");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Stack spacing={3}>
      {error && <Alert severity="error">{error}</Alert>}
      <Card>
        <Stack spacing={2}>
          {["name", "contact_email", "contact_phone"].map((k) => (
            <TextField
              key={k}
              label={
                {
                  name: "Nombre de empresa",
                  contact_email: "Email de contacto",
                  contact_phone: "Teléfono",
                }[k]
              }
              value={form[k] || ""}
              onChange={(e) => setForm((v) => ({ ...v, [k]: e.target.value }))}
              slotProps={{ input: { readOnly: !editing } }}
            />
          ))}
          <Typography>
            Usuarios: {data?.quota.used_users ?? "—"}/
            {data?.quota.max_users ?? "—"}
          </Typography>
          <Typography>
            Vehículos: {data?.quota.used_devices ?? "—"}/
            {data?.quota.max_devices ?? "—"}
          </Typography>
          <Button
            disabled={!data || busy}
            onClick={editing ? save : () => setEditing(true)}
          >
            {editing ? "Guardar" : "Editar información"}
          </Button>
        </Stack>
      </Card>
      <TenantWhatsappCard />
      {data && <AuditHistoryLink type="tenant" id={data.tenant.id} />}
    </Stack>
  );
}

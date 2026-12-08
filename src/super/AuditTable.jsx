import { useEffect, useState } from "react";
import { Alert, Stack, Box, TextField, MenuItem } from "@mui/material";
import DataTable from "../common/components/v2/DataTable";
import { api } from "../settings/v2/api";
import useCurrentRole from "../common/auth/useCurrentRole";
const labels = {
  user_created: "Crear cliente",
  user_edited: "Editar usuario",
  user_deleted: "Eliminar cliente",
  user_suspended: "Deshabilitar usuario",
  user_resumed: "Reactivar usuario",
  tenant_invited: "Invitar administrador",
  password_reset: "Resetear contraseña",
  password_changed: "Cambiar contraseña",
  tenant_created: "Crear empresa",
  tenant_edited: "Editar empresa",
  device_assigned: "Asignar cliente",
  tenant_invoice_created: "Crear factura/licencia",
  tenant_invoice_paid: "Registrar pago",
  move_user: "Mover usuario",
  move_device: "Mover vehículo",
  device_created: "Crear dispositivo",
  device_deleted: "Eliminar dispositivo",
  tenant_active: "Reactivar empresa",
  tenant_suspended: "Suspender empresa",
  tenant_cancelled: "Cancelar empresa",
};
export default function AuditTable() {
  const { isSuperAdmin } = useCurrentRole();
  const [filters, setFilters] = useState({
      tenantId: "",
      actorId: "",
      action: "",
      from: "",
      to: "",
    }),
    [page, setPage] = useState(0),
    [total, setTotal] = useState(0),
    [tenants, setTenants] = useState([]);
  const change = (key) => (event) => {
    setFilters((v) => ({ ...v, [key]: event.target.value }));
    setPage(0);
  };
  useEffect(() => {
    let active = true;
    if (isSuperAdmin)
      api("/api/super/tenants")
        .then((v) => {
          if (active) setTenants(v.items);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [isSuperAdmin]);
  const [items, setItems] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true);
    const timer = setTimeout(
      () =>
        api(
          (isSuperAdmin ? "/api/super/audit" : "/api/admin/audit") +
            "?" +
            new URLSearchParams({ ...filters, offset: String(page * 100) }),
        )
          .then((value) => {
            if (active) {
              setItems(value.items);
              setTotal(value.total || 0);
              setError("");
            }
          })
          .catch((e) => {
            if (active) setError(e.message);
          })
          .finally(() => {
            if (active) setLoading(false);
          }),
      150,
    );
    return () => {
      clearTimeout(timer);
      active = false;
    };
  }, [filters, page, isSuperAdmin]);
  return (
    <Stack spacing={2}>
      {error && <Alert severity="error">{error}</Alert>}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "repeat(3,minmax(0,1fr))" },
          gap: 2,
        }}
      >
        {isSuperAdmin && (
          <TextField
            select
            label="Filtrar empresa"
            value={filters.tenantId}
            onChange={change("tenantId")}
          >
            <MenuItem value="">Todas</MenuItem>
            {tenants.map((t) => (
              <MenuItem key={t.id} value={t.id}>
                {t.name}
              </MenuItem>
            ))}
          </TextField>
        )}
        <TextField
          select
          label="Tipo de acción"
          value={filters.action}
          onChange={change("action")}
        >
          <MenuItem value="">Todas</MenuItem>
          {Object.entries(labels).map(([key, value]) => (
            <MenuItem key={key} value={key}>
              {value}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          label="Usuario ejecutor (ID)"
          type="number"
          value={filters.actorId}
          onChange={change("actorId")}
        />
        <TextField
          label="Desde"
          type="date"
          value={filters.from}
          onChange={change("from")}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <TextField
          label="Hasta"
          type="date"
          value={filters.to}
          onChange={change("to")}
          slotProps={{ inputLabel: { shrink: true } }}
        />
      </Box>
      <DataTable
        rows={items}
        total={total}
        page={page}
        pageSize={100}
        onPageChange={setPage}
        loading={loading}
        emptyTitle="Sin movimientos registrados"
        columns={[
          {
            key: "performed_at",
            label: "Fecha",
            render: (row) => new Date(row.performed_at).toLocaleString("es-MX"),
          },
          {
            key: "action",
            label: "Acción",
            render: (row) => labels[row.action] || row.action,
          },
          {
            key: "entity",
            label: "Entidad",
            render: (row) =>
              `${{ user: "Usuario", device: "Dispositivo", tenant: "Empresa" }[row.entity_type] || row.entity_type} #${row.entity_id}`,
          },
          {
            key: "from_name",
            label: "Origen",
            render: (row) => row.from_name || "—",
          },
          {
            key: "to_name",
            label: "Destino",
            render: (row) => row.to_name || "—",
          },
          {
            key: "performed_by_name",
            label: "Ejecutado por",
            render: (row) => row.performed_by_name || "Sistema",
          },
        ]}
      />
    </Stack>
  );
}

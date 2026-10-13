import { useEffect, useState } from "react";
import { Alert, Stack } from "@mui/material";
import DataTable from "../common/components/v2/DataTable";
import { api } from "../settings/v2/api";
const labels = {
  move_user: "Mover usuario",
  move_device: "Mover vehículo",
  device_created: "Crear dispositivo",
  device_deleted: "Eliminar dispositivo",
  tenant_active: "Reactivar empresa",
  tenant_suspended: "Suspender empresa",
  tenant_cancelled: "Cancelar empresa",
};
export default function AuditTable() {
  const [items, setItems] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api("/api/super/audit")
      .then((value) => {
        if (active) setItems(value.items);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <Stack spacing={2}>
      {error && <Alert severity="error">{error}</Alert>}
      <DataTable
        rows={items}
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

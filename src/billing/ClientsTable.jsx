import { Alert, Button, Switch, Stack, Typography } from "@mui/material";
import DataTable from "../common/components/v2/DataTable";
import Badge from "../common/components/v2/Badge";
export default function ClientsTable({
  data,
  loading,
  error,
  onPage,
  onAction,
}) {
  if (error) return <Alert severity="error">{error}</Alert>;
  const columns = [
    {
      key: "name",
      label: "Cliente",
      render: (c) => (
        <>
          <Typography fontWeight={600}>{c.name}</Typography>
          <Typography variant="body2" color="text.secondary">
            {c.email}
          </Typography>
        </>
      ),
    },
    { key: "plan", label: "Plan", render: (c) => c.plan || "Sin plan" },
    {
      key: "due_date",
      label: "Vencimiento",
      render: (c) =>
        c.due_date
          ? new Date(c.due_date.slice(0, 10) + "T12:00:00").toLocaleDateString()
          : "—",
    },
    {
      key: "status",
      label: "Estado",
      render: (c) => (
        <Badge
          dot
          tone={
            c.suspended
              ? "neutral"
              : c.status === "active"
                ? "success"
                : c.status === "overdue"
                  ? "error"
                  : "warning"
          }
          label={c.suspended ? "Suspendido" : c.status || "Sin suscripción"}
        />
      ),
    },
    { key: "vehicleCount", label: "Vehículos" },
    {
      key: "suspended",
      label: "Suspensión",
      render: (c) => (
        <Switch
          checked={Boolean(c.suspended)}
          onChange={() => onAction(c, c.suspended ? "unsuspend" : "suspend")}
          slotProps={{ input: { "aria-label": "Suspender " + c.name } }}
        />
      ),
    },
    {
      key: "actions",
      label: "Acciones",
      render: (c) => (
        <Stack direction="row" sx={{ flexWrap: "wrap" }}>
          {[
            ["payment", "Pago"],
            ["extend", "Extender"],
            ["notify", "Notificar"],
            ["edit", "Editar"],
            ["audit", "Historial"],
          ].map(([action, label]) => (
            <Button
              key={action}
              size="small"
              onClick={() => onAction(c, action)}
            >
              {label}
            </Button>
          ))}
        </Stack>
      ),
    },
  ];
  return (
    <DataTable
      columns={columns}
      rows={data.items}
      rowKey="userId"
      loading={loading}
      total={data.total || 0}
      page={data.page - 1}
      onPageChange={(p) => onPage(p + 1)}
      emptyTitle="Sin clientes para este filtro"
      emptySubtitle="Prueba otro estado o una búsqueda diferente."
    />
  );
}

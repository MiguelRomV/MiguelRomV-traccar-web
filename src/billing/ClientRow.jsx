import { Button, Chip, Switch, TableCell, TableRow } from "@mui/material";
export default function ClientRow({ client, onAction }) {
  return (
    <TableRow>
      <TableCell>
        {client.name}
        <br />
        {client.email}
      </TableCell>
      <TableCell>{client.plan || "Sin plan"}</TableCell>
      <TableCell>
        {client.due_date
          ? new Date(
              client.due_date.slice(0, 10) + "T12:00:00",
            ).toLocaleDateString()
          : "—"}
      </TableCell>
      <TableCell>
        <Chip
          size="small"
          color={
            client.suspended || client.status === "overdue"
              ? "error"
              : client.status === "active"
                ? "success"
                : "warning"
          }
          label={client.suspended ? "Suspendido" : client.status}
        />
      </TableCell>
      <TableCell>{client.vehicleCount}</TableCell>
      <TableCell>
        <Switch
          checked={Boolean(client.suspended)}
          onChange={() =>
            onAction(client, client.suspended ? "unsuspend" : "suspend")
          }
          slotProps={{ input: { "aria-label": "Suspender " + client.name } }}
        />
      </TableCell>
      <TableCell sx={{ minWidth: 270 }}>
        {[
          ["payment", "Registrar pago"],
          ["extend", "Extender"],
          ["notify", "Notificar"],
          ["edit", "Editar"],
          ["audit", "Historial"],
        ].map(([action, label]) => (
          <Button
            key={action}
            size="small"
            onClick={() => onAction(client, action)}
          >
            {label}
          </Button>
        ))}
      </TableCell>
    </TableRow>
  );
}

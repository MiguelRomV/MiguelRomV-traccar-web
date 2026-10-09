import {
  Alert,
  CircularProgress,
  Pagination,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from "@mui/material";
import ClientRow from "./ClientRow";
export default function ClientsTable({
  data,
  loading,
  error,
  onPage,
  onAction,
}) {
  if (loading) return <CircularProgress />;
  if (error) return <Alert severity="error">{error}</Alert>;
  if (!data.items.length)
    return <Alert severity="info">No hay clientes para este filtro.</Alert>;
  return (
    <>
      <Paper sx={{ overflow: "auto" }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              {[
                "Cliente",
                "Plan",
                "Vencimiento",
                "Estado",
                "Vehículos",
                "Suspensión",
                "Acciones",
              ].map((h) => (
                <TableCell key={h}>{h}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {data.items.map((c) => (
              <ClientRow key={c.userId} client={c} onAction={onAction} />
            ))}
          </TableBody>
        </Table>
      </Paper>
      <Pagination
        sx={{ mt: 2 }}
        page={data.page}
        count={Math.max(1, data.pages)}
        onChange={(_e, v) => onPage(v)}
      />
    </>
  );
}

import { useEffect, useState } from "react";
import {
  Alert,
  Chip,
  CircularProgress,
  Pagination,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from "@mui/material";
import fetchOrThrow from "../../common/util/fetchOrThrow";
export default function CommandHistory({ deviceId, version }) {
  const [page, setPage] = useState(1),
    [data, setData] = useState({ items: [], total: 0 }),
    [error, setError] = useState(false),
    [loading, setLoading] = useState(false);
  useEffect(() => setPage(1), [deviceId]);
  useEffect(() => {
    if (!deviceId) return;
    const ctrl = new AbortController();
    setLoading(true);
    setError(false);
    fetchOrThrow(
      "/api/commands/history?" +
        new URLSearchParams({ deviceId, limit: 20, offset: (page - 1) * 20 }),
      { signal: ctrl.signal },
    )
      .then((r) => r.json())
      .then(setData)
      .catch((e) => {
        if (e.name !== "AbortError") setError(true);
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [deviceId, page, version]);
  if (loading) return <CircularProgress />;
  if (error)
    return <Alert severity="error">No se pudo cargar el historial.</Alert>;
  if (!data.items.length)
    return <Alert severity="info">Sin comandos registrados.</Alert>;
  return (
    <>
      <Table size="small">
        <TableHead>
          <TableRow>
            {[
              "Fecha/Hora",
              "Vehículo",
              "Comando",
              "Enviado por",
              "Método",
              "Estado",
            ].map((h) => (
              <TableCell key={h}>{h}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {data.items.map((i) => (
            <TableRow key={i.id}>
              <TableCell>{new Date(i.created_at).toLocaleString()}</TableCell>
              <TableCell>{i.device_id}</TableCell>
              <TableCell sx={{ maxWidth: 250, overflowWrap: "anywhere" }}>
                {i.command_text}
              </TableCell>
              <TableCell>{i.sent_by}</TableCell>
              <TableCell>{i.method}</TableCell>
              <TableCell>
                <Chip
                  size="small"
                  color={
                    i.status === "success"
                      ? "success"
                      : i.status === "failed"
                        ? "error"
                        : "warning"
                  }
                  label={
                    i.status === "success"
                      ? "Éxito"
                      : i.status === "failed"
                        ? "Fallido"
                        : "Pendiente"
                  }
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pagination
        page={page}
        count={Math.max(1, Math.ceil(data.total / 20))}
        onChange={(_e, v) => setPage(v)}
      />
    </>
  );
}

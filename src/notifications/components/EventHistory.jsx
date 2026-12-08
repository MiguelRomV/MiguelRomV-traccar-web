import { useEffect, useState } from "react";
import {
  Alert,
  CircularProgress,
  Pagination,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from "@mui/material";
import { newestEvents } from "../newestEvents";
import fetchOrThrow from "../../common/util/fetchOrThrow";
export default function EventHistory({ deviceId }) {
  const [items, setItems] = useState([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [page, setPage] = useState(1);
  useEffect(() => {
    const ctrl = new AbortController();
    setPage(1);
    setError("");
    if (!deviceId) return () => ctrl.abort();
    setLoading(true);
    const params = new URLSearchParams({
      deviceId,
      from: new Date(Date.now() - 86400000).toISOString(),
      to: new Date().toISOString(),
    });
    fetchOrThrow("/api/reports/events?" + params, {
      signal: ctrl.signal,
      headers: { Accept: "application/json" },
    })
      .then((r) => r.json())
      .then((events) => setItems(newestEvents(events)))
      .catch((e) => {
        if (e.name !== "AbortError") setError("No se pudo cargar el historial");
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [deviceId]);
  if (loading) return <CircularProgress />;
  if (error) return <Alert severity="error">{error}</Alert>;
  if (!items.length)
    return <Alert severity="info">Sin eventos en las últimas 24 horas.</Alert>;
  return (
    <>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Fecha/Hora</TableCell>
            <TableCell>Evento</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {items.slice((page - 1) * 25, page * 25).map((i) => (
            <TableRow key={i.id}>
              <TableCell>{new Date(i.eventTime).toLocaleString()}</TableCell>
              <TableCell>{i.type}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pagination
        count={Math.ceil(items.length / 25)}
        page={page}
        onChange={(_e, v) => setPage(v)}
      />
    </>
  );
}

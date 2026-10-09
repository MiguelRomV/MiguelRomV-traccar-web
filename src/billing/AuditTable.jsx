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
import { billingRequest } from "./api";
export default function AuditTable({ userId }) {
  const [data, setData] = useState({ items: [], total: 0 }),
    [page, setPage] = useState(1),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    billingRequest("/audit/" + userId + "?limit=20&offset=" + (page - 1) * 20)
      .then((v) => {
        if (active) setData(v);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userId, page]);
  if (loading) return <CircularProgress />;
  if (error)
    return <Alert severity="error">No se pudo cargar la auditoría.</Alert>;
  if (!data.items.length)
    return <Alert severity="info">Sin accesos registrados.</Alert>;
  return (
    <>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Fecha/Hora</TableCell>
            <TableCell>IP</TableCell>
            <TableCell>Dispositivo</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {data.items.map((i) => (
            <TableRow key={i.id}>
              <TableCell>{new Date(i.created_at).toLocaleString()}</TableCell>
              <TableCell>{i.ip || "—"}</TableCell>
              <TableCell>{i.device_type}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pagination
        page={page}
        count={Math.ceil(data.total / 20)}
        onChange={(_e, v) => setPage(v)}
      />
    </>
  );
}

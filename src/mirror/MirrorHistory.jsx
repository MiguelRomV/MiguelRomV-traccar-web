import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  IconButton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import ContentCopy from "@mui/icons-material/ContentCopy";
import Block from "@mui/icons-material/Block";
import Modal from "../common/components/v2/Modal";
import { api } from "../settings/v2/api";
export default function MirrorHistory({ version }) {
  const [rows, setRows] = useState([]),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [selected, setSelected] = useState(null),
    [busy, setBusy] = useState(false),
    [clock, setClock] = useState(() => Date.now());
  const load = useCallback(async () => {
    try {
      setRows(await api("/api/mirror/list"));
      setError("");
      setClock(Date.now());
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    void load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [load, version]);
  const copy = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      setError("No se pudo copiar el enlace.");
    }
  };
  const revoke = async () => {
    setBusy(true);
    try {
      await api(`/api/mirror/${selected.token}/revoke`, {});
      setSelected(null);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Stack spacing={2}>
      <Typography variant="h3">Enlaces Activos e Historial</Typography>
      <TextField
        label="Buscar enlaces"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {error && <Alert severity="error">{error}</Alert>}
      <Box sx={{ overflow: "auto", maxHeight: 650 }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              {[
                "Referencia",
                "Vehículos/Grupos",
                "Creado por",
                "Vigencia/Estado",
                "Clics",
                "Acciones",
              ].map((label) => (
                <TableCell key={label}>{label}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows
              .filter((row) =>
                row.referenceName
                  .toLocaleLowerCase()
                  .includes(search.toLocaleLowerCase()),
              )
              .map((row) => {
                const left = Math.max(0, new Date(row.expiresAt) - clock),
                  expired = left === 0;
                const label = row.revoked
                  ? "Revocado"
                  : expired
                    ? "Expirado"
                    : `Activo (Vence en ${Math.floor(left / 3600000)
                        .toString()
                        .padStart(2, "0")}h ${Math.floor(
                        (left % 3600000) / 60000,
                      )
                        .toString()
                        .padStart(2, "0")}m)`;
                return (
                  <TableRow key={row.id}>
                    <TableCell>{row.referenceName}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={`${row.vehicleCount} / ${row.groupCount}`}
                      />
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Avatar sx={{ width: 28, height: 28, fontSize: 12 }}>
                          {row.creatorName?.[0]}
                        </Avatar>
                        {row.creatorName}
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        color={row.revoked || expired ? "error" : "success"}
                        label={label}
                      />
                      <Typography variant="caption" display="block">
                        {new Date(row.expiresAt).toLocaleString()}
                      </Typography>
                    </TableCell>
                    <TableCell>{row.clicks}</TableCell>
                    <TableCell>
                      <IconButton
                        aria-label={`Copiar enlace ${row.referenceName}`}
                        onClick={() => copy(row.url)}
                      >
                        <ContentCopy fontSize="small" />
                      </IconButton>
                      <IconButton
                        aria-label={`Revocar enlace ${row.referenceName}`}
                        disabled={row.revoked || expired}
                        onClick={() => setSelected(row)}
                      >
                        <Block fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                );
              })}
            {!rows.length && (
              <TableRow>
                <TableCell colSpan={6}>Aún no hay enlaces creados.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Box>
      <Modal
        open={Boolean(selected)}
        onClose={busy ? undefined : () => setSelected(null)}
        title="Revocar enlace espejo"
        actions={
          <>
            <Button disabled={busy} onClick={() => setSelected(null)}>
              Cancelar
            </Button>
            <Button
              color="error"
              variant="contained"
              disabled={busy}
              onClick={revoke}
            >
              Revocar enlace
            </Button>
          </>
        }
      >
        <Typography>
          El enlace «{selected?.referenceName}» dejará de permitir acceso.
        </Typography>
      </Modal>
    </Stack>
  );
}

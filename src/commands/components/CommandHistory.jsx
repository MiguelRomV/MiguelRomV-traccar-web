import { useState, useEffect } from "react";
import { Alert } from "@mui/material";
import DataTable from "../../common/components/v2/DataTable";
import Badge from "../../common/components/v2/Badge";
import fetchOrThrow from "../../common/util/fetchOrThrow";
export default function CommandHistory({ deviceId, version }) {
  const [page, setPage] = useState(1),
    [data, setData] = useState({ items: [], total: 0 }),
    [error, setError] = useState(false),
    [loading, setLoading] = useState(false);
  useEffect(() => setPage(1), [deviceId, version]);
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
  if (error)
    return <Alert severity="error">No se pudo cargar el historial.</Alert>;
  return (
    <DataTable
      loading={loading}
      rows={data.items}
      total={data.total}
      page={page - 1}
      onPageChange={(p) => setPage(p + 1)}
      emptyTitle="TodavÃ­a no hay comandos"
      emptySubtitle="Los envÃ­os y sus confirmaciones aparecerÃ¡n aquÃ­."
      columns={[
        {
          key: "created_at",
          label: "Fecha / hora",
          render: (i) => new Date(i.created_at).toLocaleString(),
        },
        { key: "device_id", label: "VehÃ­culo" },
        {
          key: "command_text",
          label: "Comando",
          render: (i) => (
            <span style={{ overflowWrap: "anywhere" }}>{i.command_text}</span>
          ),
        },
        { key: "sent_by", label: "Enviado por" },
        { key: "method", label: "MÃ©todo" },
        {
          key: "status",
          label: "Estado",
          render: (i) => (
            <Badge
              tone={
                i.status === "success"
                  ? "success"
                  : i.status === "failed"
                    ? "error"
                    : "warning"
              }
              label={
                i.status === "success"
                  ? "Ejecutado"
                  : i.status === "failed"
                    ? "Fallido"
                    : "Enviado / esperando GPS"
              }
            />
          ),
        },
      ]}
    />
  );
}

import PageHeader from "../common/components/v2/PageHeader";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  TextField,
} from "@mui/material";
import { billingRequest } from "./api";
import KpiCards from "./KpiCards";
import ClientsTable from "./ClientsTable";
import ClientModal from "./ClientModal";
export default function BillingPage() {
  const navigate = useNavigate();
  const [kpis, setKpis] = useState(),
    [plans, setPlans] = useState([]),
    [data, setData] = useState({ items: [], page: 1, pages: 0 }),
    [search, setSearch] = useState(""),
    [debounced, setDebounced] = useState(""),
    [status, setStatus] = useState(""),
    [page, setPage] = useState(1),
    [version, setVersion] = useState(0),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [feedback, setFeedback] = useState(""),
    [modal, setModal] = useState(),
    [confirm, setConfirm] = useState(),
    [saving, setSaving] = useState(false);
  const loadKpis = useCallback(
    () =>
      Promise.all([billingRequest("/kpis"), billingRequest("/plans")]).then(
        ([k, p]) => {
          setKpis(k);
          setPlans(p);
        },
      ),
    [],
  );
  useEffect(() => {
    loadKpis().catch((e) => setError(e.message));
  }, [loadKpis, version]);
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    billingRequest(
      "/clients?" +
        new URLSearchParams({ search: debounced, status, page, limit: 20 }),
    )
      .then((v) => {
        if (active) setData(v);
      })
      .catch((e) => {
        if (active) {
          setError(e.message);
          if (e.status === 403) navigate("/", { replace: true });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [debounced, status, page, version, navigate]);
  const action = (client, action) => {
    setFeedback("");
    if (action === "suspend" || action === "unsuspend")
      setConfirm({ client, action });
    else setModal({ client, action });
  };
  const suspend = async () => {
    setSaving(true);
    try {
      await billingRequest(
        "/clients/" + confirm.client.userId + "/" + confirm.action,
        {},
      );
      setConfirm(undefined);
      setVersion((v) => v + 1);
      setFeedback("Estado actualizado");
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Box sx={{ p: { xs: 2, md: 5 } }}>
      <PageHeader
        title="Cobro"
        subtitle="Control de ingresos y vigencias de tu operación"
      />
      {feedback && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {feedback}
        </Alert>
      )}
      <KpiCards data={kpis} />
      <Box sx={{ display: "flex", gap: 2, mb: 3, flexWrap: "wrap" }}>
        <TextField
          label="Buscar cliente…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <TextField
          select
          label="Estado"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          sx={{ minWidth: 180 }}
        >
          {[
            ["", "Todos"],
            ["active", "Activos"],
            ["upcoming", "Por vencer"],
            ["overdue", "Vencidos"],
            ["suspended", "Suspendidos"],
          ].map(([v, label]) => (
            <MenuItem key={v} value={v}>
              {label}
            </MenuItem>
          ))}
        </TextField>
      </Box>
      <ClientsTable
        data={data}
        loading={loading}
        error={error}
        onPage={setPage}
        onAction={action}
      />
      {modal && (
        <ClientModal
          key={modal.client.userId + "-" + modal.action}
          {...modal}
          plans={plans}
          onClose={() => setModal(undefined)}
          onSaved={(message) => {
            setModal(undefined);
            setFeedback(message);
            setVersion((v) => v + 1);
          }}
        />
      )}
      <Dialog
        open={Boolean(confirm)}
        onClose={saving ? undefined : () => setConfirm(undefined)}
      >
        <DialogTitle>
          {confirm?.action === "suspend"
            ? "Confirmar suspensión"
            : "Reactivar cuenta"}
        </DialogTitle>
        <DialogContent>
          {confirm?.client.name}:{" "}
          {confirm?.action === "suspend"
            ? "La cuenta perderá acceso al servicio."
            : "La cuenta recuperará el acceso si no tiene otra restricción."}
        </DialogContent>
        <DialogActions>
          <Button disabled={saving} onClick={() => setConfirm(undefined)}>
            Cancelar
          </Button>
          <Button
            disabled={saving}
            color={confirm?.action === "suspend" ? "error" : "primary"}
            onClick={suspend}
          >
            Confirmar
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

import { useEffect, useState } from "react";
import { Alert, Button, MenuItem, Stack, TextField } from "@mui/material";
import DataTable from "../common/components/v2/DataTable";
import Modal from "../common/components/v2/Modal";
import { api } from "../settings/v2/api";
import { useToast } from "../common/components/v2/Toast";
const money = (v) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(
    Number(v) || 0,
  );
export default function CompanyBilling() {
  const [data, setData] = useState({ items: [], invoices: [] }),
    [version, setVersion] = useState(0),
    [open, setOpen] = useState(false),
    [form, setForm] = useState({
      tenantId: "",
      amount: "",
      description: "",
      dueDate: "",
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const toast = useToast();
  useEffect(() => {
    let active = true;
    api("/api/super/company-billing")
      .then((v) => {
        if (active) {
          setData(v);
          setError("");
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [version]);
  const save = async () => {
    setBusy(true);
    try {
      await api("/api/super/company-billing", {
        ...form,
        amount: Number(form.amount),
        tenantId: Number(form.tenantId),
      });
      setOpen(false);
      setVersion((v) => v + 1);
      toast("Factura/licencia registrada");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const pay = async (row) => {
    setBusy(true);
    try {
      await api(`/api/super/company-billing/${row.id}/pay`, {});
      setVersion((v) => v + 1);
      toast("Pago registrado");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Stack spacing={3}>
      {error && <Alert severity="error">{error}</Alert>}
      <Button
        variant="contained"
        onClick={() => {
          setForm({ tenantId: "", amount: "", description: "", dueDate: "" });
          setError("");
          setOpen(true);
        }}
      >
        Nueva factura/licencia manual
      </Button>
      <DataTable
        rows={data.items}
        emptyTitle="Sin empresas"
        columns={[
          { key: "name", label: "Empresa" },
          { key: "license_type", label: "Licencia" },
          { key: "billed", label: "Facturado", render: (r) => money(r.billed) },
          { key: "paid", label: "Pagado", render: (r) => money(r.paid) },
          { key: "debt", label: "Deuda", render: (r) => money(r.debt) },
          {
            key: "status",
            label: "Estado",
            render: (r) =>
              ({
                active: "Activa",
                suspended: "Suspendida",
                cancelled: "Cancelada",
              })[r.status],
          },
        ]}
      />
      <DataTable
        rows={data.invoices}
        emptyTitle="Sin facturas/licencias registradas"
        columns={[
          { key: "tenant_name", label: "Empresa" },
          { key: "description", label: "Concepto" },
          { key: "amount", label: "Importe", render: (r) => money(r.amount) },
          {
            key: "due_date",
            label: "Vencimiento",
            render: (r) => new Date(r.due_date).toLocaleDateString("es-MX"),
          },
          {
            key: "status",
            label: "Pago",
            render: (r) => (r.status === "paid" ? "Pagado" : "Pendiente"),
          },
          {
            key: "actions",
            label: "Acciones",
            render: (r) => (
              <Button
                disabled={busy || r.status === "paid"}
                onClick={() => pay(r)}
              >
                Registrar pago
              </Button>
            ),
          },
        ]}
      />
      <Modal
        open={open}
        onClose={busy ? undefined : () => setOpen(false)}
        title="Factura/licencia manual"
        actions={
          <>
            <Button disabled={busy} onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="contained"
              disabled={
                busy ||
                !form.tenantId ||
                Number(form.amount) <= 0 ||
                !form.description.trim() ||
                !form.dueDate
              }
              onClick={save}
            >
              Guardar
            </Button>
          </>
        }
      >
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            select
            label="Empresa"
            value={form.tenantId}
            onChange={(e) =>
              setForm((v) => ({ ...v, tenantId: e.target.value }))
            }
          >
            {data.items
              .filter((t) => t.status !== "cancelled")
              .map((t) => (
                <MenuItem key={t.id} value={t.id}>
                  {t.name}
                </MenuItem>
              ))}
          </TextField>
          {["description", "amount", "dueDate"].map((k) => (
            <TextField
              key={k}
              label={
                {
                  description: "Concepto",
                  amount: "Importe MXN",
                  dueDate: "Vencimiento",
                }[k]
              }
              type={
                k === "amount" ? "number" : k === "dueDate" ? "date" : "text"
              }
              value={form[k]}
              slotProps={{ inputLabel: { shrink: true } }}
              onChange={(e) => setForm((v) => ({ ...v, [k]: e.target.value }))}
            />
          ))}
        </Stack>
      </Modal>
    </Stack>
  );
}

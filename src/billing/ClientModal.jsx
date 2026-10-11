import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import { billingRequest } from "./api";
import AuditTable from "./AuditTable";
const tabs = ["Info", "Pago", "Extender", "Notificar", "Auditoría"];
export default function ClientModal({
  client,
  action,
  plans,
  onClose,
  onSaved,
}) {
  const [tab, setTab] = useState(
      { edit: 0, payment: 1, extend: 2, notify: 3, audit: 4 }[action] || 0,
    ),
    [amount, setAmount] = useState(""),
    [method, setMethod] = useState("transfer"),
    [days, setDays] = useState("7"),
    [channel, setChannel] = useState("whatsapp"),
    [message, setMessage] = useState(""),
    [plan, setPlan] = useState(client.plan_id || ""),
    [status, setStatus] = useState(client.status || "pending"),
    [due, setDue] = useState(
      client.due_date ? client.due_date.slice(0, 10) : "",
    ),
    [notes, setNotes] = useState(client.notes || ""),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [delivery, setDelivery] = useState(null);
  useEffect(() => {
    if (tab !== 3) return;
    let active = true;
    billingRequest("/delivery")
      .then((value) => {
        if (active) setDelivery(value);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [tab]);
  const recipient = channel === "whatsapp" ? client.phone : client.email;
  const canDeliver = Boolean(
    recipient?.trim() &&
    delivery &&
    (delivery.dryRun || delivery[channel]?.available),
  );
  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const route = "/clients/" + client.userId;
      if (tab === 0)
        await billingRequest(
          route,
          {
            plan_id: Number(plan),
            ...(client.suspended ? {} : { status }),
            due_date: due || null,
            notes,
          },
          "PUT",
        );
      if (tab === 1)
        await billingRequest(route + "/payment", { amount, method, notes });
      if (tab === 2)
        await billingRequest(route + "/extend", { days: Number(days) });
      const sent =
        tab === 3
          ? await billingRequest(route + "/notify", { channel, message })
          : null;
      onSaved(
        tab === 3
          ? sent.dryRun
            ? "Prueba simulada: no se envió ningún mensaje real."
            : channel === "whatsapp"
              ? "Notificación enviada a WhatsApp."
              : "Notificación enviada por email."
          : "Cambios guardados",
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };
  const valid =
    tab === 0
      ? Boolean(plan)
      : tab === 1
        ? /^\d+(\.\d{1,2})?$/.test(amount) && Number(amount) > 0
        : tab === 2
          ? Number.isInteger(Number(days)) &&
            Number(days) >= 1 &&
            Number(days) <= 365
          : tab === 3
            ? Boolean(message.trim()) && canDeliver
            : false;
  return (
    <Dialog open onClose={saving ? undefined : onClose} fullWidth maxWidth="md">
      <DialogTitle>{client.name}</DialogTitle>
      <DialogContent sx={{ display: "grid", gap: 2 }}>
        <Tabs value={tab} onChange={(_e, v) => setTab(v)} variant="scrollable">
          {tabs.map((t) => (
            <Tab key={t} label={t} />
          ))}
        </Tabs>
        {error && <Alert severity="error">{error}</Alert>}
        {tab === 0 && (
          <>
            <Typography>
              {client.email} · {client.vehicleCount} vehículos
            </Typography>
            <Typography>
              Último acceso:{" "}
              {client.lastLogin
                ? new Date(client.lastLogin).toLocaleString()
                : "—"}{" "}
              · {client.lastDevice || "—"}
            </Typography>
            <TextField
              select
              label="Plan"
              value={plan}
              onChange={(e) => setPlan(e.target.value)}
            >
              {plans.map((p) => (
                <MenuItem key={p.id} value={p.id}>
                  {p.name} · {p.price} {p.currency}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Estado"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              {["active", "pending", "overdue", "cancelled"].map((s) => (
                <MenuItem key={s} value={s}>
                  {s}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              type="date"
              label="Vencimiento"
              value={due}
              onChange={(e) => setDue(e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <TextField
              label="Notas"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              multiline
              slotProps={{ htmlInput: { maxLength: 1000 } }}
            />
          </>
        )}
        {tab === 1 && (
          <>
            <TextField
              label="Importe"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              slotProps={{ htmlInput: { inputMode: "decimal" } }}
            />
            <TextField
              select
              label="Método"
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              {["cash", "transfer", "card", "other"].map((v) => (
                <MenuItem key={v} value={v}>
                  {v}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Notas"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              slotProps={{ htmlInput: { maxLength: 1000 } }}
            />
          </>
        )}
        {tab === 2 && (
          <TextField
            type="number"
            label="Días (1–365)"
            value={days}
            onChange={(e) => setDays(e.target.value)}
          />
        )}{" "}
        {tab === 3 && (
          <>
            <Typography
              data-sensitive="phone"
              sx={{ overflowWrap: "anywhere" }}
            >
              {recipient
                ? "Destinatario: " + recipient
                : channel === "whatsapp"
                  ? "Este cliente no tiene teléfono configurado. Edítalo primero."
                  : "Este cliente no tiene email configurado."}
            </Typography>
            <Alert
              severity={
                !delivery || delivery.dryRun || delivery[channel]?.available
                  ? "info"
                  : "warning"
              }
            >
              {!delivery
                ? "Verificando servicio de envío…"
                : delivery.dryRun
                  ? "Pruebas locales: no se enviará ningún mensaje real."
                  : delivery[channel]?.available
                    ? channel === "whatsapp"
                      ? "Se enviará vía WhatsApp al número del cliente."
                      : "Se enviará por email al cliente."
                    : channel === "whatsapp"
                      ? delivery.whatsapp.configured
                        ? "Evolution no disponible. Verifica en Ajustes → Cuenta."
                        : "La conexión con WhatsApp no está configurada. Verifica en Ajustes → Cuenta."
                      : "El envío por email no está configurado."}
            </Alert>
            <TextField
              select
              label="Canal"
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
            >
              <MenuItem value="whatsapp">WhatsApp</MenuItem>
              <MenuItem value="email">Email</MenuItem>
            </TextField>
            <TextField
              label="Mensaje"
              multiline
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              slotProps={{ htmlInput: { maxLength: 2000 } }}
            />
          </>
        )}
        {tab === 4 && <AuditTable userId={client.userId} />}
      </DialogContent>
      <DialogActions>
        <Button disabled={saving} onClick={onClose}>
          Cerrar
        </Button>
        {tab !== 4 && (
          <Button
            variant="contained"
            disabled={saving || !valid}
            onClick={save}
          >
            {tab === 3 ? "Enviar notificación" : "Guardar"}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

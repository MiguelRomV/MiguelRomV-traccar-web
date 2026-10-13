import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  Stack,
  TextField,
  Tooltip,
  Typography,
  Tabs,
  Tab,
} from "@mui/material";
import Add from "@mui/icons-material/Add";
import EditOutlined from "@mui/icons-material/EditOutlined";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import BlockOutlined from "@mui/icons-material/BlockOutlined";
import PlayArrowOutlined from "@mui/icons-material/PlayArrowOutlined";
import DeleteOutline from "@mui/icons-material/DeleteOutlineOutlined";
import SectionLayout from "../common/components/v2/SectionLayout";
import SettingsMenu from "../settings/components/SettingsMenu";
import PageHeader from "../common/components/v2/PageHeader";
import Card from "../common/components/v2/Card";
import DataTable from "../common/components/v2/DataTable";
import Modal from "../common/components/v2/Modal";
import WizardStepper from "../common/components/v2/WizardStepper";
import { useToast } from "../common/components/v2/Toast";
import { api } from "../settings/v2/api";
import ConsolidatedUsers from "./ConsolidatedUsers";
import AuditTable from "./AuditTable";

const statusLabels = {
  active: "Activo",
  suspended: "Suspendido",
  cancelled: "Cancelado",
};
const metricLabels = [
  ["total_tenants", "Empresas"],
  ["active_tenants", "Activas"],
  ["suspended_tenants", "Suspendidas"],
  ["total_users", "Usuarios"],
  ["total_devices", "Vehículos"],
  ["mrr", "Ingreso mensual estimado"],
];
const blank = {
  name: "",
  owner_name: "",
  owner_email: "",
  contact_email: "",
  contact_phone: "",
  max_users: 50,
  max_devices: 50,
  license_type: "standard",
  notes: "",
};
const amount = (value) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);

export default function TenantsPage() {
  const [tab, setTab] = useState(0);
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [dashboard, setDashboard] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editor, setEditor] = useState(null);
  const [form, setForm] = useState(blank);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState(null);
  const [confirmation, setConfirmation] = useState("");
  const [detail, setDetail] = useState(null);
  const [modalError, setModalError] = useState("");
  const [manualInvitation, setManualInvitation] = useState(null);
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [list, metrics] = await Promise.all([
        api("/api/super/tenants"),
        api("/api/super/dashboard"),
      ]);
      setRows(list.items);
      setDashboard(metrics);
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const edit = (tenant = {}) => {
    setEditor(tenant);
    setForm({ ...blank, ...tenant });
    setStep(0);
    setModalError("");
  };
  const change = (key) => (e) =>
    setForm((value) => ({ ...value, [key]: e.target.value }));
  const validCompany =
    form.name.trim() &&
    (editor?.id || /^\S+@\S+\.\S+$/.test(form.owner_email)) &&
    (!form.contact_email || /^\S+@\S+\.\S+$/.test(form.contact_email)) &&
    (!form.contact_phone || /^\+?[1-9]\d{7,14}$/.test(form.contact_phone));
  const validQuota = [form.max_users, form.max_devices].every(
    (v) => Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 100000,
  );
  const save = async () => {
    setBusy(true);
    setModalError("");
    try {
      const body = editor.id
        ? {
            name: form.name.trim(),
            max_users: Number(form.max_users),
            max_devices: Number(form.max_devices),
            notes: form.notes,
          }
        : {
            ...form,
            name: form.name.trim(),
            owner_email: form.owner_email.trim(),
            max_users: Number(form.max_users),
            max_devices: Number(form.max_devices),
          };
      const value = await api(
        editor.id ? `/api/super/tenants/${editor.id}` : "/api/super/tenants",
        body,
        editor.id ? "PATCH" : "POST",
      );
      const invitation = value?.invitation;
      const manual =
        invitation?.method === "manual" && invitation?.temporaryPassword;
      const invitationPending =
        value?.invitation_sent === false ||
        invitation?.sent === false ||
        invitation?.delivered === false;
      toast(
        editor.id
          ? "Empresa actualizada"
          : manual
            ? "Empresa creada. Comparte las credenciales de acceso con su administrador."
            : invitationPending
              ? value?.invitation_error === "smtp_not_configured"
                ? "Empresa creada. Invitación por email pendiente: el servicio de correo no está configurado."
                : "Empresa creada. La invitación por email quedó pendiente."
              : "Empresa creada e invitación preparada",
        invitationPending ? "warning" : "success",
      );
      if (manual) setManualInvitation(invitation);
      setEditor(null);
      await refresh();
    } catch (e) {
      setModalError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const ask = (tenant, type) => {
    setAction({ tenant, type });
    setConfirmation("");
    setModalError("");
  };
  const perform = async () => {
    setBusy(true);
    setModalError("");
    try {
      await api(
        `/api/super/tenants/${action.tenant.id}${action.type === "cancel" ? "" : `/${action.type}`}`,
        action.type === "cancel" ? undefined : {},
        action.type === "cancel" ? "DELETE" : "POST",
      );
      toast(
        action.type === "suspend"
          ? "Empresa suspendida"
          : action.type === "resume"
            ? "Empresa reactivada"
            : "Licencia cancelada",
      );
      setAction(null);
      setDetail(null);
      await refresh();
    } catch (e) {
      setModalError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const showDetail = async (tenant) => {
    setBusy(true);
    try {
      setDetail(await api(`/api/super/tenants/${tenant.id}`));
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const actionLabels = {
    suspend: "Suspender empresa",
    resume: "Reactivar empresa",
    cancel: "Cancelar licencia",
  };
  const tenant = detail?.tenant;
  const invitationText = manualInvitation
    ? `Bienvenido a VigilaTeh.\nAcceso: ${window.location.origin}/login\nEmail: ${manualInvitation.email}\nContraseña temporal: ${manualInvitation.temporaryPassword}\nAl entrar deberás cambiar esta contraseña.`
    : "";
  return (
    <SectionLayout title="Ajustes" menu={<SettingsMenu />}>
      <Box sx={{ p: { xs: 2, md: 4 } }}>
        <PageHeader
          title="Clientes (Empresas)"
          subtitle="Licencias, cuotas y operación de cada empresa."
          actions={
            tab === 0 && (
              <Button
                variant="contained"
                startIcon={<Add />}
                onClick={() => edit()}
              >
                Nuevo cliente
              </Button>
            )
          }
        />
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        <Tabs
          value={tab}
          onChange={(_, value) => setTab(value)}
          aria-label="Secciones Clientes Empresas"
          sx={{ mb: 3 }}
        >
          <Tab label="Empresas" />
          <Tab label="Usuarios" />
          <Tab label="Auditoría" />
        </Tabs>
        {tab === 1 && <ConsolidatedUsers tenants={rows} onChanged={refresh} />}
        {tab === 2 && <AuditTable />}
        {tab === 0 && (
          <>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "repeat(2,minmax(0,1fr))",
                  lg: "repeat(3,minmax(0,1fr))",
                },
                gap: 2,
                mb: 3,
              }}
            >
              {metricLabels.map(([key, label]) => (
                <Card key={key} padding={2}>
                  <Typography variant="caption" color="text.secondary">
                    {label}
                  </Typography>
                  <Typography
                    variant="h2"
                    sx={{
                      overflowWrap: "anywhere",
                      fontVariantNumeric: "tabular-nums",
                      mt: 1,
                    }}
                  >
                    {key === "mrr"
                      ? amount(dashboard[key])
                      : (dashboard[key] ?? "—")}
                  </Typography>
                </Card>
              ))}
            </Box>
            <DataTable
              rows={rows}
              loading={loading}
              emptyTitle="Sin empresas"
              emptySubtitle="Crea el primer cliente con su administrador independiente."
              columns={[
                {
                  key: "name",
                  label: "Empresa",
                  sortable: true,
                  render: (r) => <Box sx={{ minWidth: 140 }}>{r.name}</Box>,
                },
                {
                  key: "owner_email",
                  label: "Admin",
                  render: (r) => (
                    <Box sx={{ minWidth: 160, overflowWrap: "anywhere" }}>
                      <Typography variant="body2">
                        {r.owner_name || r.owner?.name || "—"}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {r.owner_email || r.owner?.email || "—"}
                      </Typography>
                    </Box>
                  ),
                },
                { key: "license_type", label: "Plan" },
                {
                  key: "used_users",
                  label: "Usuarios",
                  render: (r) => `${r.used_users ?? 0}/${r.max_users}`,
                },
                {
                  key: "used_devices",
                  label: "Vehículos",
                  render: (r) => `${r.used_devices ?? 0}/${r.max_devices}`,
                },
                {
                  key: "status",
                  label: "Estado",
                  render: (r) => (
                    <Chip
                      size="small"
                      label={statusLabels[r.status] || r.status}
                      color={
                        r.status === "active"
                          ? "success"
                          : r.status === "suspended"
                            ? "warning"
                            : "default"
                      }
                      variant="outlined"
                    />
                  ),
                },
                {
                  key: "created_at",
                  label: "Alta",
                  render: (r) =>
                    r.created_at
                      ? new Date(r.created_at).toLocaleDateString("es-MX")
                      : "—",
                },
                {
                  key: "actions",
                  label: "Acciones",
                  render: (r) => (
                    <Stack direction="row">
                      {[
                        [
                          VisibilityOutlined,
                          "Ver detalle",
                          () => showDetail(r),
                          false,
                        ],
                        [
                          EditOutlined,
                          "Editar cuotas",
                          () => edit(r),
                          r.status === "cancelled",
                        ],
                        [
                          r.status === "suspended"
                            ? PlayArrowOutlined
                            : BlockOutlined,
                          r.status === "suspended" ? "Reactivar" : "Suspender",
                          () =>
                            ask(
                              r,
                              r.status === "suspended" ? "resume" : "suspend",
                            ),
                          r.status === "cancelled",
                        ],
                        [
                          DeleteOutline,
                          "Cancelar licencia",
                          () => ask(r, "cancel"),
                          r.status === "cancelled",
                        ],
                      ].map(([Icon, label, run, disabled]) => (
                        <Tooltip key={label} title={label}>
                          <span>
                            <IconButton
                              disabled={busy || disabled}
                              aria-label={`${label} ${r.name}`}
                              onClick={run}
                              color={
                                label === "Cancelar licencia"
                                  ? "error"
                                  : "default"
                              }
                            >
                              <Icon fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                      ))}
                    </Stack>
                  ),
                },
              ]}
            />
          </>
        )}
      </Box>
      <Modal
        open={Boolean(editor)}
        title={editor?.id ? "Editar empresa y cuotas" : "Nuevo cliente"}
        onClose={busy ? undefined : () => setEditor(null)}
        actions={
          <>
            <Button disabled={busy} onClick={() => setEditor(null)}>
              Cancelar
            </Button>
            {step === 1 && (
              <Button disabled={busy} onClick={() => setStep(0)}>
                Atrás
              </Button>
            )}
            <Button
              variant="contained"
              disabled={busy || !validCompany || (step === 1 && !validQuota)}
              onClick={step === 0 ? () => setStep(1) : save}
            >
              {busy
                ? "Guardando…"
                : step === 0
                  ? "Siguiente"
                  : editor?.id
                    ? "Guardar cambios"
                    : "Crear e invitar"}
            </Button>
          </>
        }
      >
        <WizardStepper
          activeStep={step}
          steps={["Empresa y administrador", "Cuotas y licencia"]}
        />
        <Stack spacing={2}>
          {modalError && <Alert severity="error">{modalError}</Alert>}
          {step === 0 ? (
            <>
              <TextField
                label="Nombre de la empresa"
                value={form.name}
                onChange={change("name")}
                required
              />
              {!editor?.id && (
                <>
                  <TextField
                    label="Nombre del administrador"
                    value={form.owner_name}
                    onChange={change("owner_name")}
                  />
                  <TextField
                    label="Email del administrador"
                    type="email"
                    value={form.owner_email}
                    onChange={change("owner_email")}
                    required
                    helperText="Se enviará una invitación con una contraseña temporal."
                  />
                  <TextField
                    label="Email de contacto"
                    type="email"
                    value={form.contact_email}
                    onChange={change("contact_email")}
                  />
                  <TextField
                    label="Teléfono de contacto"
                    type="tel"
                    value={form.contact_phone}
                    onChange={change("contact_phone")}
                    helperText="Formato internacional con código de país."
                  />
                </>
              )}
            </>
          ) : (
            <>
              <Alert severity="info">
                El administrador gestiona una empresa independiente y conecta su
                propio WhatsApp.
              </Alert>
              <TextField
                type="number"
                label="Cuota de usuarios"
                value={form.max_users}
                onChange={change("max_users")}
                slotProps={{ htmlInput: { min: 1, max: 100000 } }}
              />
              <TextField
                type="number"
                label="Cuota de vehículos"
                value={form.max_devices}
                onChange={change("max_devices")}
                slotProps={{ htmlInput: { min: 1, max: 100000 } }}
              />
              {!editor?.id && (
                <TextField
                  label="Tipo de licencia"
                  value={form.license_type}
                  onChange={change("license_type")}
                />
              )}
              <TextField
                multiline
                minRows={3}
                label="Notas internas"
                value={form.notes || ""}
                onChange={change("notes")}
                slotProps={{ htmlInput: { maxLength: 2000 } }}
              />
            </>
          )}
        </Stack>
      </Modal>
      <Modal
        open={Boolean(action)}
        title={actionLabels[action?.type] || "Confirmar acción"}
        onClose={busy ? undefined : () => setAction(null)}
        actions={
          <>
            <Button disabled={busy} onClick={() => setAction(null)}>
              Cancelar
            </Button>
            <Button
              disabled={
                busy ||
                (action?.type === "cancel" && confirmation !== "CANCELAR")
              }
              color={action?.type === "resume" ? "primary" : "error"}
              variant="contained"
              onClick={perform}
            >
              {busy ? "Guardando…" : "Confirmar"}
            </Button>
          </>
        }
      >
        <Stack spacing={2}>
          {modalError && <Alert severity="error">{modalError}</Alert>}
          <Typography fontWeight={600}>{action?.tenant.name}</Typography>
          <Alert severity={action?.type === "resume" ? "info" : "warning"}>
            {action?.type === "resume"
              ? "Los usuarios de esta empresa recuperarán el acceso según sus permisos."
              : action?.type === "suspend"
                ? "Los usuarios de esta empresa perderán el acceso hasta que la reactives."
                : "La licencia quedará cancelada y los usuarios perderán el acceso. Los datos se conservan."}
          </Alert>
          {action?.type === "cancel" && (
            <TextField
              label="Escribe CANCELAR para confirmar"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              autoComplete="off"
            />
          )}
        </Stack>
      </Modal>
      <Modal
        open={Boolean(detail)}
        title={tenant?.name || "Detalle de empresa"}
        size="lg"
        onClose={() => setDetail(null)}
        actions={
          <>
            <Button onClick={() => setDetail(null)}>Cerrar</Button>
            {tenant && tenant.status !== "cancelled" && (
              <Button
                color={tenant.status === "suspended" ? "primary" : "error"}
                variant="contained"
                onClick={() => {
                  setDetail(null);
                  ask(
                    tenant,
                    tenant.status === "suspended" ? "resume" : "suspend",
                  );
                }}
              >
                {tenant.status === "suspended" ? "Reactivar" : "Suspender"}
              </Button>
            )}
          </>
        }
      >
        <Stack spacing={3}>
          <Typography>
            Estado: {statusLabels[tenant?.status] || tenant?.status} · WhatsApp:{" "}
            {tenant?.evolution_status === "open" ? "Conectado" : "Desconectado"}
          </Typography>
          <Typography variant="h3">Usuarios</Typography>
          <DataTable
            rows={detail?.users || []}
            emptyTitle="Sin usuarios"
            columns={[
              { key: "name", label: "Nombre" },
              { key: "email", label: "Email" },
              {
                key: "role",
                label: "Rol",
                render: (u) => u.role || u.attributes?.tenant_role || "VIEWER",
              },
            ]}
          />
          <Typography variant="h3">Vehículos</Typography>
          <DataTable
            rows={detail?.devices || []}
            emptyTitle="Sin vehículos"
            columns={[
              { key: "name", label: "Nombre" },
              { key: "status", label: "Estado" },
            ]}
          />
          <Typography variant="h3">Historial de pagos</Typography>
          <DataTable
            rows={detail?.payments || []}
            emptyTitle="Sin pagos registrados"
            columns={[
              {
                key: "created_at",
                label: "Fecha",
                render: (r) =>
                  r.created_at
                    ? new Date(r.created_at).toLocaleDateString("es-MX")
                    : "—",
              },
              {
                key: "amount",
                label: "Importe",
                render: (r) => amount(r.amount),
              },
              { key: "status", label: "Estado" },
            ]}
          />
        </Stack>
      </Modal>
      <Modal
        open={Boolean(manualInvitation)}
        title="Credenciales del nuevo administrador"
        onClose={() => setManualInvitation(null)}
        actions={
          <Button onClick={() => setManualInvitation(null)}>
            Cerrar y ocultar credenciales
          </Button>
        }
      >
        <Stack spacing={2}>
          <Alert severity="info">
            Comparte estos datos por un canal seguro. La contraseña temporal
            solo se muestra en esta ocasión; al entrar, el administrador deberá
            cambiarla.
          </Alert>
          <TextField
            label="Email"
            value={manualInvitation?.email || ""}
            slotProps={{ input: { readOnly: true } }}
          />
          <TextField
            label="Contraseña temporal"
            value={manualInvitation?.temporaryPassword || ""}
            autoComplete="off"
            slotProps={{ input: { readOnly: true } }}
          />
          <Button
            variant="contained"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(invitationText);
                toast("Credenciales copiadas");
              } catch {
                toast("El navegador no permitió copiar", "error");
              }
            }}
          >
            Copiar credenciales
          </Button>
          <Button
            component="a"
            href={`https://wa.me/?text=${encodeURIComponent(invitationText)}`}
            target="_blank"
            rel="noopener noreferrer"
            variant="outlined"
          >
            Compartir por WhatsApp
          </Button>
          <Button
            component="a"
            href={`mailto:${encodeURIComponent(manualInvitation?.email || "")}?subject=${encodeURIComponent("Acceso a VigilaTeh")}&body=${encodeURIComponent(invitationText)}`}
            variant="outlined"
          >
            Preparar invitación por email
          </Button>
        </Stack>
      </Modal>
    </SectionLayout>
  );
}

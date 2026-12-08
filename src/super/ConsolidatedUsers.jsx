import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  MenuItem,
  Stack,
  TextField,
  Typography,
  IconButton,
  Tooltip,
} from "@mui/material";
import DeleteOutline from "@mui/icons-material/DeleteOutlineOutlined";
import DataTable from "../common/components/v2/DataTable";
import Modal from "../common/components/v2/Modal";
import { useToast } from "../common/components/v2/Toast";
import { api } from "../settings/v2/api";
import TenantMoveModal from "./TenantMoveModal";
import AuditHistoryLink from "./AuditHistoryLink";
const roles = {
    SUPER_ADMIN: "Súper Admin",
    ADMIN: "Admin",
    MANAGER: "Manager",
    VIEWER: "Viewer",
  },
  states = { active: "Activo", suspended: "Suspendido", pending: "Pendiente" };
export default function ConsolidatedUsers({ tenants }) {
  const [data, setData] = useState({ items: [], total: 0 }),
    [filters, setFilters] = useState({
      search: "",
      tenantId: "",
      role: "",
      state: "",
    }),
    [page, setPage] = useState(0),
    [version, setVersion] = useState(0),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [action, setAction] = useState(null),
    [form, setForm] = useState({}),
    [busy, setBusy] = useState(false),
    [secret, setSecret] = useState(null);
  const [confirmation, setConfirmation] = useState("");
  const toast = useToast();
  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const value = await api(
          "/api/super/users?" +
            new URLSearchParams({ ...filters, offset: String(page * 20) }),
        );
        if (active) {
          setData(value);
          setError("");
        }
      } catch (e) {
        if (active) setError(e.message);
      } finally {
        if (active) setLoading(false);
      }
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [filters, page, version]);
  const change = (key) => (event) => {
    setFilters((v) => ({ ...v, [key]: event.target.value }));
    setPage(0);
  };
  const open = (type, user) => {
    setAction({ type, user });
    setForm({
      name: user.name,
      email: user.email,
      phone: user.phone || "",
      role: user.role,
    });
    setError("");
    setConfirmation("");
  };
  const save = async () => {
    setBusy(true);
    try {
      if (action.type === "delete")
        await api(
          `/api/super/users/${action.user.id}`,
          { confirmation },
          "DELETE",
        );
      else if (action.type === "reset")
        setSecret(
          await api(`/api/super/users/${action.user.id}/reset-password`, {}),
        );
      else if (action.type === "disable")
        await api(`/api/admin/users/${action.user.id}/suspend`, {
          disabled: action.user.state !== "suspended",
        });
      else
        await api(
          `/api/admin/users/${action.user.id}`,
          {
            name: form.name,
            email: form.email,
            phone: form.phone,
            ...(!action.user.is_owner && action.user.role !== "SUPER_ADMIN"
              ? { role: form.role }
              : {}),
          },
          "PUT",
        );
      setAction(null);
      setVersion((v) => v + 1);
      toast("Usuario actualizado");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Stack spacing={2}>
      {error && <Alert severity="error">{error}</Alert>}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "repeat(4,minmax(0,1fr))" },
          gap: 2,
        }}
      >
        <TextField
          label="Buscar nombre o email"
          value={filters.search}
          onChange={change("search")}
        />
        <TextField
          select
          label="Filtrar empresa"
          value={filters.tenantId}
          onChange={change("tenantId")}
        >
          <MenuItem value="">Todas</MenuItem>
          {tenants.map((t) => (
            <MenuItem key={t.id} value={t.id}>
              {t.name}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          label="Filtrar rol"
          value={filters.role}
          onChange={change("role")}
        >
          <MenuItem value="">Todos</MenuItem>
          {Object.entries(roles).map(([k, v]) => (
            <MenuItem key={k} value={k}>
              {v}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          label="Filtrar estado"
          value={filters.state}
          onChange={change("state")}
        >
          <MenuItem value="">Todos</MenuItem>
          {Object.entries(states).map(([k, v]) => (
            <MenuItem key={k} value={k}>
              {v}
            </MenuItem>
          ))}
        </TextField>
      </Box>
      <DataTable
        rows={data.items}
        total={data.total}
        page={page}
        onPageChange={setPage}
        loading={loading}
        emptyTitle="Sin usuarios coincidentes"
        columns={[
          { key: "name", label: "Nombre" },
          { key: "email", label: "Email" },
          { key: "tenant_name", label: "Empresa" },
          { key: "role", label: "Rol", render: (u) => roles[u.role] },
          { key: "state", label: "Estado", render: (u) => states[u.state] },
          {
            key: "last_login",
            label: "Último login",
            render: (u) =>
              u.last_login
                ? new Date(u.last_login).toLocaleString("es-MX")
                : "—",
          },
          {
            key: "actions",
            label: "Acciones",
            render: (u) => (
              <Stack direction="row" sx={{ flexWrap: "wrap", minWidth: 200 }}>
                <Button onClick={() => open("detail", u)}>Ver detalle</Button>
                <Button
                  disabled={u.is_internal}
                  onClick={() => open("edit", u)}
                >
                  Editar
                </Button>
                <Button
                  disabled={
                    u.is_internal || u.is_owner || u.role === "SUPER_ADMIN"
                  }
                  onClick={() => open("move", u)}
                >
                  Mover
                </Button>
                <Button
                  disabled={
                    u.is_internal || u.is_owner || u.role === "SUPER_ADMIN"
                  }
                  onClick={() => open("disable", u)}
                >
                  {u.state === "suspended" ? "Reactivar" : "Deshabilitar"}
                </Button>
                <Button
                  disabled={u.is_internal || u.role === "SUPER_ADMIN"}
                  onClick={() => open("reset", u)}
                >
                  Resetear contraseña
                </Button>
                <Tooltip
                  title={
                    u.is_owner
                      ? "Transfiere primero la propiedad de la empresa"
                      : "Eliminar usuario"
                  }
                >
                  <span>
                    <IconButton
                      color="error"
                      aria-label={`Eliminar ${u.name}`}
                      disabled={
                        u.is_internal || u.is_owner || u.role === "SUPER_ADMIN"
                      }
                      onClick={() => open("delete", u)}
                    >
                      <DeleteOutline />
                    </IconButton>
                  </span>
                </Tooltip>
              </Stack>
            ),
          },
        ]}
      />
      <TenantMoveModal
        kind="user"
        entity={action?.type === "move" ? action.user : null}
        onClose={() => setAction(null)}
        onMoved={() => setVersion((v) => v + 1)}
      />
      <Modal
        open={Boolean(action && action.type !== "move")}
        onClose={busy ? undefined : () => setAction(null)}
        title={
          {
            edit: "Editar usuario",
            detail: "Detalle del usuario",
            disable: "Cambiar acceso",
            reset: "Resetear contraseña",
            delete: "Eliminar usuario",
          }[action?.type] || ""
        }
        actions={
          <>
            <Button disabled={busy} onClick={() => setAction(null)}>
              Cancelar
            </Button>
            {action?.type !== "detail" && (
              <Button
                variant="contained"
                disabled={
                  busy ||
                  (action?.type === "delete" && confirmation !== "ELIMINAR") ||
                  (action?.type === "edit" &&
                    (!form.name?.trim() ||
                      !/^\S+@\S+\.\S+$/.test(form.email || "") ||
                      (form.phone && !/^\+?[1-9]\d{7,14}$/.test(form.phone))))
                }
                onClick={save}
              >
                Confirmar
              </Button>
            )}
          </>
        }
      >
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          {action?.type === "edit" ? (
            <>
              {["name", "email", "phone"].map((k) => (
                <TextField
                  key={k}
                  label={
                    { name: "Nombre", email: "Email", phone: "Teléfono" }[k]
                  }
                  value={form[k] || ""}
                  onChange={(e) =>
                    setForm((v) => ({ ...v, [k]: e.target.value }))
                  }
                />
              ))}
              {!action.user.is_owner && action.user.role !== "SUPER_ADMIN" && (
                <TextField
                  select
                  label="Rol"
                  value={form.role || "VIEWER"}
                  onChange={(e) =>
                    setForm((v) => ({ ...v, role: e.target.value }))
                  }
                >
                  {Object.entries(roles)
                    .filter(([k]) => k !== "SUPER_ADMIN")
                    .map(([k, v]) => (
                      <MenuItem key={k} value={k}>
                        {v}
                      </MenuItem>
                    ))}
                </TextField>
              )}
            </>
          ) : action?.type === "detail" ? (
            <>
              <AuditHistoryLink type="user" id={action.user.id} />
              {["name", "email", "tenant_name"].map((k) => (
                <Typography key={k}>{action.user[k]}</Typography>
              ))}
              <Typography>
                {roles[action.user.role]} · {states[action.user.state]}
              </Typography>
            </>
          ) : action?.type === "delete" ? (
            <>
              <Alert severity="warning">
                ¿Eliminar permanentemente el usuario {action.user.name}? Se
                borrarán sus accesos, pero sus dispositivos y datos permanecerán
                asignados a la empresa. Escribe ELIMINAR para confirmar.
              </Alert>
              <TextField
                label="Escribe ELIMINAR"
                autoComplete="off"
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
              />
            </>
          ) : (
            <Alert severity="warning">
              {action?.type === "reset"
                ? "Se generará una contraseña temporal y se cerrarán las sesiones anteriores. El usuario deberá cambiarla al entrar."
                : "Se cambiará el acceso de este cliente."}
            </Alert>
          )}
        </Stack>
      </Modal>
      <Modal
        open={Boolean(secret)}
        onClose={() => setSecret(null)}
        title="Contraseña temporal"
        actions={<Button onClick={() => setSecret(null)}>Cerrar</Button>}
      >
        <Stack spacing={2}>
          <Typography>{secret?.email}</Typography>
          <TextField
            label="Contraseña temporal"
            value={secret?.temporaryPassword || ""}
            slotProps={{ input: { readOnly: true } }}
          />
          <Button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(secret.temporaryPassword);
                toast("Contraseña copiada");
              } catch {
                toast("No se pudo copiar", "error");
              }
            }}
          >
            Copiar
          </Button>
          <Typography>
            Se muestra una sola vez. Al entrar, el usuario deberá cambiarla.
          </Typography>
        </Stack>
      </Modal>
    </Stack>
  );
}

import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import DataTable from "../common/components/v2/DataTable";
import Modal from "../common/components/v2/Modal";
import { useToast } from "../common/components/v2/Toast";
import { api } from "../settings/v2/api";
import TenantMoveModal from "./TenantMoveModal";

const roles = {
  SUPER_ADMIN: "Súper Admin",
  ADMIN: "Admin",
  MANAGER: "Manager",
  VIEWER: "Viewer",
};
const states = {
  active: "Activo",
  suspended: "Suspendido",
  pending: "Pendiente",
};
export default function ConsolidatedUsers({ tenants, onChanged }) {
  const [data, setData] = useState({ items: [], total: 0 }),
    [filters, setFilters] = useState({
      search: "",
      tenantId: "",
      role: "",
      mobile: "",
    }),
    [page, setPage] = useState(0),
    [version, setVersion] = useState(0),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [action, setAction] = useState(null),
    [form, setForm] = useState({}),
    [busy, setBusy] = useState(false),
    [modalError, setModalError] = useState("");
  const toast = useToast();
  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const result = await api(
          `/api/super/users?${new URLSearchParams({ ...filters, offset: String(page * 20) })}`,
        );
        if (active) {
          setData(result);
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
  const change = (field) => (event) => {
    setFilters((current) => ({ ...current, [field]: event.target.value }));
    setPage(0);
  };
  const open = (type, user) => {
    setAction({ type, user });
    setForm({
      name: user.name,
      email: user.email,
      phone: user.phone || "",
      role: user.role,
      androidId: "",
    });
    setModalError("");
  };
  const refreshed = () => {
    setVersion((value) => value + 1);
    onChanged?.();
  };
  const save = async () => {
    setBusy(true);
    setModalError("");
    try {
      if (action.type === "register")
        await api("/api/admin/register-mobile-device", {
          userId: action.user.id,
          androidId: form.androidId.toLowerCase(),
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
      toast(
        action.type === "register"
          ? "Celular registrado"
          : "Usuario actualizado",
      );
      setAction(null);
      refreshed();
    } catch (e) {
      setModalError(e.message);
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
          {Object.entries(roles).map(([value, label]) => (
            <MenuItem key={value} value={value}>
              {label}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          label="Filtrar dispositivo móvil"
          value={filters.mobile}
          onChange={change("mobile")}
        >
          <MenuItem value="">Todos</MenuItem>
          <MenuItem value="registered">Registrado</MenuItem>
          <MenuItem value="unregistered">Sin registrar</MenuItem>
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
          {
            key: "name",
            label: "Nombre",
            render: (u) => <Box sx={{ minWidth: 140 }}>{u.name}</Box>,
          },
          {
            key: "email",
            label: "Email",
            render: (u) => <Box sx={{ minWidth: 190 }}>{u.email}</Box>,
          },
          { key: "tenant_name", label: "Empresa" },
          { key: "role", label: "Rol", render: (u) => roles[u.role] },
          {
            key: "state",
            label: "Estado",
            render: (u) => states[u.state] || "—",
          },
          {
            key: "last_login",
            label: "Último login",
            render: (u) =>
              u.last_login
                ? new Date(u.last_login).toLocaleString("es-MX")
                : "—",
          },
          {
            key: "mobile",
            label: "Dispositivo móvil",
            render: (u) => (
              <Stack spacing={1}>
                <Chip
                  size="small"
                  label={u.device_id ? "Registrado" : "Sin registrar"}
                  color={u.device_id ? "success" : "warning"}
                />
                {u.unique_id && (
                  <Typography
                    variant="caption"
                    sx={{ fontFamily: "monospace" }}
                  >
                    {u.unique_id.replace(/^android-/, "")}
                  </Typography>
                )}
              </Stack>
            ),
          },
          {
            key: "actions",
            label: "Acciones",
            render: (u) => (
              <Stack direction="row" sx={{ flexWrap: "wrap", minWidth: 180 }}>
                <Button onClick={() => open("detail", u)}>Ver detalle</Button>
                <Button onClick={() => open("edit", u)}>Editar</Button>
                <Button
                  disabled={u.is_owner || u.role === "SUPER_ADMIN"}
                  onClick={() => open("move", u)}
                >
                  Mover
                </Button>
                <Button
                  disabled={Boolean(u.device_id) || u.state === "suspended"}
                  onClick={() => open("register", u)}
                >
                  Registrar móvil
                </Button>
              </Stack>
            ),
          },
        ]}
      />
      <TenantMoveModal
        kind="user"
        entity={action?.type === "move" ? action.user : null}
        onClose={() => setAction(null)}
        onMoved={refreshed}
      />
      <Modal
        open={Boolean(action && action.type !== "move")}
        onClose={busy ? undefined : () => setAction(null)}
        title={
          action?.type === "register"
            ? "Registrar móvil"
            : action?.type === "edit"
              ? "Editar usuario"
              : "Detalle del usuario"
        }
        actions={
          <>
            <Button disabled={busy} onClick={() => setAction(null)}>
              {action?.type === "detail" ? "Cerrar" : "Cancelar"}
            </Button>
            {action?.type !== "detail" && (
              <Button
                variant="contained"
                disabled={
                  busy ||
                  (action?.type === "register" &&
                    !/^[a-fA-F0-9]{16}$/.test(form.androidId || "")) ||
                  (action?.type === "edit" &&
                    (!form.name?.trim() ||
                      !/^\S+@\S+\.\S+$/.test(form.email || "") ||
                      (form.phone && !/^\+?[1-9]\d{7,14}$/.test(form.phone))))
                }
                onClick={save}
              >
                {action?.type === "register" ? "Registrar" : "Guardar"}
              </Button>
            )}
          </>
        }
      >
        <Stack spacing={2} sx={{ pt: 1 }}>
          {modalError && <Alert severity="error">{modalError}</Alert>}
          {action?.type === "detail" ? (
            <>
              {["name", "email", "tenant_name", "role", "state"].map(
                (field) => (
                  <Typography key={field}>
                    {
                      {
                        name: "Nombre",
                        email: "Email",
                        tenant_name: "Empresa",
                        role: "Rol",
                        state: "Estado",
                      }[field]
                    }
                    :{" "}
                    {field === "role"
                      ? roles[action.user[field]]
                      : field === "state"
                        ? states[action.user[field]]
                        : action.user[field]}
                  </Typography>
                ),
              )}
              <Typography>
                Celular: {action.user.unique_id || "Sin registrar"}
              </Typography>
            </>
          ) : action?.type === "register" ? (
            <>
              <Typography>{action.user.name}</Typography>
              <TextField
                label="Android ID"
                value={form.androidId || ""}
                onChange={(e) =>
                  setForm((current) => ({
                    ...current,
                    androidId: e.target.value,
                  }))
                }
                inputProps={{ maxLength: 16 }}
              />
            </>
          ) : (
            <>
              {[
                ["name", "Nombre"],
                ["email", "Email"],
                ["phone", "Teléfono"],
              ].map(([field, label]) => (
                <TextField
                  key={field}
                  label={label}
                  value={form[field] || ""}
                  onChange={(e) =>
                    setForm((current) => ({
                      ...current,
                      [field]: e.target.value,
                    }))
                  }
                />
              ))}
              {!action?.user.is_owner &&
                action?.user.role !== "SUPER_ADMIN" && (
                  <TextField
                    select
                    label="Rol"
                    value={form.role || "VIEWER"}
                    onChange={(e) =>
                      setForm((current) => ({
                        ...current,
                        role: e.target.value,
                      }))
                    }
                  >
                    {Object.entries(roles)
                      .filter(([value]) => value !== "SUPER_ADMIN")
                      .map(([value, label]) => (
                        <MenuItem key={value} value={value}>
                          {label}
                        </MenuItem>
                      ))}
                  </TextField>
                )}
            </>
          )}
        </Stack>
      </Modal>
    </Stack>
  );
}

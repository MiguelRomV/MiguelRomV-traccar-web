import { useEffect, useState } from "react";
import {
  Avatar,
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import Add from "@mui/icons-material/Add";
import EditOutlined from "@mui/icons-material/EditOutlined";
import LockOutlined from "@mui/icons-material/LockOutlined";
import MoreTime from "@mui/icons-material/MoreTime";
import Block from "@mui/icons-material/Block";
import PhoneAndroidOutlined from "@mui/icons-material/PhoneAndroidOutlined";
import DeleteOutline from "@mui/icons-material/DeleteOutlineOutlined";
import SectionLayout from "../../common/components/v2/SectionLayout";
import { colors, spacing } from "../../common/theme/v2/tokens";
import SettingsMenu from "../components/SettingsMenu";
import PageHeader from "../../common/components/v2/PageHeader";
import FilterBar from "../../common/components/v2/FilterBar";
import DataTable from "../../common/components/v2/DataTable";
import Badge from "../../common/components/v2/Badge";
import Modal from "../../common/components/v2/Modal";
import { useToast } from "../../common/components/v2/Toast";
import UserWizard from "./UserWizard";
import { api, roleLabel } from "./api";
export default function UsersPage() {
  const [data, setData] = useState({ items: [], total: 0 }),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState(""),
    [page, setPage] = useState(0),
    [loading, setLoading] = useState(true),
    [version, setVersion] = useState(0),
    [wizard, setWizard] = useState(null),
    [action, setAction] = useState(null),
    [days, setDays] = useState("30"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    toast = useToast();
  const [mobileUser, setMobileUser] = useState(null);
  const [androidId, setAndroidId] = useState("");
  const [mobileError, setMobileError] = useState("");
  const registered = (u) => Boolean(u.mobileDevice || u.mobileDeviceId);
  const saveMobile = async () => {
    setBusy(true);
    setMobileError("");
    try {
      if (registered(mobileUser)) {
        await api(
          `/api/admin/mobile-device/${mobileUser.id}`,
          undefined,
          "DELETE",
        );
      } else {
        await api("/api/admin/register-mobile-device", {
          userId: mobileUser.id,
          androidId: androidId.trim().toLowerCase(),
        });
      }
      toast(
        registered(mobileUser)
          ? "Dispositivo móvil eliminado"
          : "Dispositivo móvil registrado",
      );
      setMobileUser(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setMobileError(e.message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    setLoading(true);
    const timer = setTimeout(
      () =>
        api(
          "/api/admin/users?" +
            new URLSearchParams({
              search,
              status,
              limit: 20,
              offset: page * 20,
            }),
        )
          .then(setData)
          .catch((e) => setError(e.message))
          .finally(() => setLoading(false)),
      250,
    );
    return () => clearTimeout(timer);
  }, [search, status, page, version]);
  const done = () => {
    setWizard(null);
    setVersion((v) => v + 1);
  };
  const perform = async () => {
    setBusy(true);
    try {
      await api(
        "/api/admin/users/" + action.user.id + "/" + action.type,
        action.type === "extend"
          ? { days: Number(days) }
          : { disabled: !action.user.disabled },
      );
      toast("Usuario actualizado");
      setAction(null);
      setVersion((v) => v + 1);
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const expires = (u) => {
    if (!u.expirationTime)
      return <Typography color="text.secondary">Permanente</Typography>;
    const remaining = Math.ceil(
      (Date.parse(u.expirationTime) -
        Date.parse(new Date().toISOString().slice(0, 10))) /
        86400000,
    );
    return (
      <>
        <Typography>
          {new Date(u.expirationTime).toLocaleDateString()}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {remaining < 0
            ? "Venció hace " + Math.abs(remaining) + " días"
            : "Vence en " + remaining + " días"}
        </Typography>
      </>
    );
  };
  return (
    <SectionLayout title="Ajustes" menu={<SettingsMenu />}>
      <Box sx={{ p: { xs: 2, md: spacing.section / 8 } }}>
        <PageHeader
          title="Usuarios"
          subtitle="Gestiona perfiles, permisos y vigencias"
          actions={
            <Button
              variant="contained"
              startIcon={<Add />}
              onClick={() => setWizard({})}
            >
              Nuevo usuario
            </Button>
          }
        />
        <FilterBar
          search={search}
          onSearch={(v) => {
            setSearch(v);
            setPage(0);
          }}
          placeholder="Buscar nombre o email"
          filters={[
            { value: "", label: "Todos" },
            { value: "active", label: "Activos" },
            { value: "suspended", label: "Suspendidos" },
            { value: "overdue", label: "Vencidos" },
            { value: "upcoming", label: "Por vencer" },
          ]}
          value={status}
          onFilter={(v) => {
            setStatus(v);
            setPage(0);
          }}
        />
        {error && (
          <Typography color="error" sx={{ mb: 2 }}>
            {error}
          </Typography>
        )}
        <DataTable
          rows={data.items}
          total={data.total}
          page={page}
          onPageChange={setPage}
          loading={loading}
          emptyTitle="No encontramos usuarios"
          emptySubtitle="Ajusta los filtros o crea el primer usuario de tu equipo."
          columns={[
            {
              key: "name",
              label: "Nombre",
              render: (u) => (
                <Stack
                  direction="row"
                  spacing={1.5}
                  sx={{ alignItems: "center" }}
                >
                  <Avatar
                    sx={{
                      width: 32,
                      height: 32,
                      fontSize: 14,
                      bgcolor: colors.selected,
                      color: "primary.main",
                    }}
                  >
                    {u.name?.[0]}
                  </Avatar>
                  <Typography fontWeight={600}>{u.name}</Typography>
                </Stack>
              ),
            },
            { key: "email", label: "Email" },
            { key: "role", label: "Rol", render: (u) => roleLabel(u) },
            { key: "vehicleCount", label: "Vehículos" },
            {
              key: "mobileDevice",
              label: "Dispositivo móvil",
              render: (u) =>
                registered(u) ? (
                  <Chip
                    icon={<PhoneAndroidOutlined />}
                    label="Celular registrado"
                    size="small"
                    color="success"
                    variant="outlined"
                  />
                ) : (
                  <Typography variant="caption" color="text.secondary">
                    Sin registrar
                  </Typography>
                ),
            },
            { key: "expirationTime", label: "Vence", render: expires },
            {
              key: "state",
              label: "Estado",
              render: (u) => (
                <Badge
                  dot
                  label={
                    {
                      active: "Activo",
                      suspended: "Suspendido",
                      overdue: "Vencido",
                      upcoming: "Por vencer",
                    }[u.state]
                  }
                  tone={
                    {
                      active: "success",
                      suspended: "neutral",
                      overdue: "error",
                      upcoming: "warning",
                    }[u.state]
                  }
                />
              ),
            },
            {
              key: "actions",
              label: "Acciones",
              render: (u) => (
                <Stack direction="row">
                  <Tooltip
                    title={
                      registered(u)
                        ? "Eliminar dispositivo móvil"
                        : "Registrar dispositivo móvil"
                    }
                  >
                    <IconButton
                      color={registered(u) ? "error" : "primary"}
                      aria-label={`${registered(u) ? "Eliminar" : "Registrar"} dispositivo móvil de ${u.name}`}
                      onClick={() => {
                        setMobileUser(u);
                        setAndroidId("");
                        setMobileError("");
                      }}
                    >
                      {registered(u) ? (
                        <DeleteOutline fontSize="small" />
                      ) : (
                        <PhoneAndroidOutlined fontSize="small" />
                      )}
                    </IconButton>
                  </Tooltip>
                  {[
                    [EditOutlined, "Editar", () => setWizard({ user: u })],
                    [
                      LockOutlined,
                      "Permisos",
                      () => setWizard({ user: u, permissionsOnly: true }),
                    ],
                    [
                      MoreTime,
                      "Extender",
                      () => {
                        setDays("30");
                        setAction({ user: u, type: "extend" });
                      },
                    ],
                    [
                      Block,
                      u.disabled ? "Reactivar" : "Desactivar",
                      () => setAction({ user: u, type: "suspend" }),
                    ],
                  ].map(([Icon, label, run]) => (
                    <Tooltip key={label} title={label}>
                      <IconButton
                        aria-label={label + " " + u.name}
                        onClick={run}
                      >
                        <Icon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  ))}
                </Stack>
              ),
            },
          ]}
        />
        {wizard && (
          <UserWizard
            {...wizard}
            onClose={() => setWizard(null)}
            onSaved={done}
          />
        )}
        <Modal
          open={Boolean(mobileUser)}
          onClose={busy ? undefined : () => setMobileUser(null)}
          title={
            registered(mobileUser || {})
              ? "Eliminar dispositivo móvil"
              : "Registrar dispositivo móvil"
          }
          actions={
            <>
              <Button disabled={busy} onClick={() => setMobileUser(null)}>
                Cancelar
              </Button>
              <Button
                variant="contained"
                color={registered(mobileUser || {}) ? "error" : "primary"}
                disabled={
                  busy ||
                  (!registered(mobileUser || {}) &&
                    !/^[a-f0-9]{16}$/i.test(androidId.trim()))
                }
                onClick={saveMobile}
              >
                {busy
                  ? "Guardando…"
                  : registered(mobileUser || {})
                    ? "Eliminar dispositivo"
                    : "Registrar dispositivo"}
              </Button>
            </>
          }
        >
          <Stack spacing={2}>
            {mobileError && <Alert severity="error">{mobileError}</Alert>}
            <Typography>{mobileUser?.name}</Typography>
            {registered(mobileUser || {}) ? (
              <Alert severity="warning">
                Se eliminará el dispositivo móvil y se detendrá el rastreo de
                este celular.
              </Alert>
            ) : (
              <>
                <Typography color="text.secondary">
                  Pide al usuario el ID que aparece en «Mi dispositivo móvil»
                  dentro de la app.
                </Typography>
                <TextField
                  autoFocus
                  label="Android ID"
                  value={androidId}
                  disabled={busy}
                  onChange={(e) => setAndroidId(e.target.value)}
                  error={
                    Boolean(androidId) &&
                    !/^[a-f0-9]{16}$/i.test(androidId.trim())
                  }
                  helperText="16 caracteres: números y letras de la a a la f."
                  autoComplete="off"
                  slotProps={{ htmlInput: { maxLength: 16 } }}
                />
              </>
            )}
          </Stack>
        </Modal>
        <Modal
          open={Boolean(action)}
          onClose={busy ? undefined : () => setAction(null)}
          title={
            action?.type === "extend"
              ? "Extender vigencia"
              : action?.user.disabled
                ? "Reactivar usuario"
                : "Desactivar usuario"
          }
          actions={
            <>
              <Button onClick={() => setAction(null)}>Cancelar</Button>
              <Button
                variant="contained"
                disabled={
                  busy ||
                  (action?.type === "extend" &&
                    (!Number.isInteger(Number(days)) ||
                      Number(days) < 1 ||
                      Number(days) > 3650))
                }
                onClick={perform}
              >
                Confirmar
              </Button>
            </>
          }
        >
          <Typography sx={{ mb: 3 }}>{action?.user.name}</Typography>
          {action?.type === "extend" ? (
            <TextField
              fullWidth
              type="number"
              label="Días adicionales"
              value={days}
              onChange={(e) => setDays(e.target.value)}
            />
          ) : (
            <Typography color="text.secondary">
              La cuenta {action?.user.disabled ? "recuperará" : "perderá"}{" "}
              acceso al servicio.
            </Typography>
          )}
        </Modal>
      </Box>
    </SectionLayout>
  );
}

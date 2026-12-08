import { useEffect, useState } from "react";
import {
  Avatar,
  Box,
  Button,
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
import DeleteOutline from "@mui/icons-material/DeleteOutlineOutlined";
import { useNavigate } from "react-router-dom";
import Block from "@mui/icons-material/Block";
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
  const navigate = useNavigate();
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
        "/api/admin/users/" +
          action.user.id +
          (action.type === "delete" ? "" : "/" + action.type),
        action.type === "extend"
          ? { days: Number(days) }
          : action.type === "delete"
            ? undefined
            : { disabled: !action.user.disabled },
        action.type === "delete" ? "DELETE" : "POST",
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
          title="Clientes"
          subtitle="Gestiona perfiles, permisos y vigencias"
          actions={
            <Button
              variant="contained"
              startIcon={<Add />}
              onClick={() => setWizard({})}
            >
              Nuevo cliente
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
                  {[
                    [
                      DeleteOutline,
                      "Eliminar",
                      () => setAction({ user: u, type: "delete" }),
                    ],
                    [MoreTime, "Cobrar", () => navigate("/settings/billing")],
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
          open={Boolean(action)}
          onClose={busy ? undefined : () => setAction(null)}
          title={
            action?.type === "delete"
              ? "Eliminar cliente"
              : action?.type === "extend"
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

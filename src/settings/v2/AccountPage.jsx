import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import EmailOutlined from "@mui/icons-material/EmailOutlined";
import LaptopWindows from "@mui/icons-material/LaptopWindows";
import Android from "@mui/icons-material/Android";
import Apple from "@mui/icons-material/Apple";
import Language from "@mui/icons-material/Language";
import SectionLayout from "../../common/components/v2/SectionLayout";
import { colors, spacing } from "../../common/theme/v2/tokens";
import SettingsMenu from "../components/SettingsMenu";
import PageHeader from "../../common/components/v2/PageHeader";
import Card from "../../common/components/v2/Card";
import SectionTitle from "../../common/components/v2/SectionTitle";
import Badge from "../../common/components/v2/Badge";
import Modal from "../../common/components/v2/Modal";
import DataTable from "../../common/components/v2/DataTable";
import { useToast } from "../../common/components/v2/Toast";
import { logout } from "../../common/components/SideNav";
import { sessionActions } from "../../store";
import PasswordStrength from "./PasswordStrength";
import WhatsappStatusCard from "./WhatsappStatusCard";
import { api, strongPassword, roleLabel } from "./api";
function parseAgent(agent = "") {
  const os = /android/i.test(agent)
    ? "Android"
    : /iphone|ipad/i.test(agent)
      ? "iOS"
      : /windows/i.test(agent)
        ? "Windows"
        : /macintosh/i.test(agent)
          ? "Mac"
          : "Linux / otro";
  const match = agent.match(/(Edg|Firefox|Chrome|Version)\/([\d.]+)/);
  return {
    os,
    browser: match
      ? (match[1] === "Edg"
          ? "Edge"
          : match[1] === "Version"
            ? "Safari"
            : match[1]) +
        " " +
        match[2]
      : "Navegador desconocido",
  };
}
export default function AccountPage() {
  const user = useSelector((s) => s.session.user),
    dispatch = useDispatch(),
    navigate = useNavigate(),
    toast = useToast();
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [modal, setModal] = useState(""),
    [name, setName] = useState(user.name),
    [phone, setPhone] = useState(user.phone || ""),
    [password, setPassword] = useState(""),
    [current, setCurrent] = useState(""),
    [confirm, setConfirm] = useState(""),
    [busy, setBusy] = useState(false),
    [page, setPage] = useState(0),
    [history, setHistory] = useState({ items: [], total: 0 }),
    [detail, setDetail] = useState(null),
    [clock, setClock] = useState(() => Date.now()),
    [activity, setActivity] = useState(() => Date.now());
  const [locationStatus, setLocationStatus] = useState("checking");
  useEffect(() => {
    let mounted = true;
    const refresh = () => {
      const bridge = window.VigilaTehBridge;
      if (bridge?.getBackgroundLocationStatus)
        bridge
          .getBackgroundLocationStatus()
          .then((value) => {
            if (mounted) setLocationStatus(value);
          })
          .catch(() => {
            if (mounted) setLocationStatus("unavailable");
          });
      else if (bridge) setLocationStatus("update_required");
    };
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("vigilateh-permissions-changed", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      mounted = false;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("vigilateh-permissions-changed", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  useEffect(() => {
    api("/api/account")
      .then(setData)
      .catch((e) => setError(e.message));
    const timer = setInterval(() => setClock(Date.now()), 30000);
    const update = () => setActivity(Date.now());
    window.addEventListener("pointerdown", update);
    window.addEventListener("keydown", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pointerdown", update);
      window.removeEventListener("keydown", update);
    };
  }, []);
  useEffect(() => {
    if (modal === "history")
      api("/api/account/sessions?limit=20&offset=" + page * 20)
        .then(setHistory)
        .catch((e) => toast(e.message, "error"));
  }, [modal, page, toast]);
  const relative = (value) => {
    if (!value) return "No disponible";
    const minutes = Math.max(
      0,
      Math.floor((clock - new Date(value).getTime()) / 60000),
    );
    return minutes < 1
      ? "Ahora"
      : minutes < 60
        ? "hace " + minutes + " min"
        : "hace " + Math.floor(minutes / 60) + " h";
  };
  const parsed = parseAgent(data?.agent),
    DeviceIcon =
      parsed.os === "Android"
        ? Android
        : ["Mac", "iOS"].includes(parsed.os)
          ? Apple
          : LaptopWindows;
  const execute = async (action) => {
    setBusy(true);
    try {
      await action();
      setModal("");
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const columns = [
    {
      key: "created_at",
      label: "Fecha / hora",
      render: (r) => new Date(r.created_at).toLocaleString(),
    },
    { key: "device_type", label: "Dispositivo" },
    {
      key: "ip",
      label: "IP de conexión",
      render: (r) => r.ip || "No disponible",
    },
    {
      key: "success",
      label: "Resultado",
      render: (r) => (
        <Badge
          tone={r.success ? "success" : "error"}
          label={r.success ? "Correcto" : "Fallido"}
        />
      ),
    },
    {
      key: "actions",
      label: "Acciones",
      render: (r) => (
        <Button size="small" onClick={() => setDetail(r)}>
          Detalles
        </Button>
      ),
    },
  ];
  return (
    <SectionLayout title="Ajustes" menu={<SettingsMenu />}>
      <Box
        sx={{
          p: { xs: 2, md: spacing.section / 8 },
          maxWidth: 1040,
          width: "100%",
          mx: "auto",
          boxSizing: "border-box",
        }}
      >
        <PageHeader
          title="Mi Cuenta"
          subtitle="Gestiona tu sesión y seguridad"
        />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        <Stack spacing={spacing.section / 8}>
          <Card>
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={3}

              sx={{ alignItems: { sm: "center" } }}
            >
              <Avatar
                sx={{
                  width: 72,
                  height: 72,
                  fontSize: 28,
                  fontWeight: 700,
                  background: `linear-gradient(135deg,${colors.primary},${colors.accent})`,
                }}
              >
                {user.name
                  ?.split(" ")
                  .slice(0, 2)
                  .map((v) => v[0])
                  .join("")}
              </Avatar>
              <Box sx={{ flex: 1 }}>
                <Typography variant="h2">{user.name}</Typography>
                <Stack
                  direction="row"

                  spacing={1}
                  sx={{ alignItems: "center", my: 1 }}
                >
                  <EmailOutlined fontSize="small" color="action" />
                  <Typography color="text.secondary">{user.email}</Typography>
                </Stack>
                <Badge
                  label={roleLabel(user)}
                  tone={user.administrator ? "info" : "neutral"}
                />
                {data?.createdAt && (
                  <Typography variant="caption" display="block" sx={{ mt: 1 }}>
                    Alta: {new Date(data.createdAt).toLocaleDateString()}
                  </Typography>
                )}
              </Box>
              <Button
                variant="outlined"
                onClick={() => {
                  setName(user.name);
                  setPhone(user.phone || "");
                  setModal("profile");
                }}
              >
                Editar perfil
              </Button>
            </Stack>
          </Card>
          {user.administrator === true && <WhatsappStatusCard />}
          <Card>
            <SectionTitle
              title="Sesión actual"
              action={<Badge label="Actual" tone="success" />}
            />
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                gap: 3,
              }}
            >
              {[
                [
                  "Dispositivo",
                  <Stack key="device" direction="row" spacing={1}>
                    <DeviceIcon fontSize="small" />
                    {parsed.os}
                  </Stack>,
                ],
                [
                  "Navegador",
                  <Stack key="browser" direction="row" spacing={1}>
                    <Language fontSize="small" />
                    {parsed.browser}
                  </Stack>,
                ],
                ["IP de conexión", data?.ip || "No disponible"],
                [
                  "Primera actividad registrada",
                  data?.session?.first_seen
                    ? new Date(data.session.first_seen).toLocaleString() +
                      " · " +
                      relative(data.session.first_seen)
                    : "No disponible",
                ],
                ["Última actividad en esta pestaña", relative(activity)],
              ].map(([label, value]) => (
                <Box key={label}>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ textTransform: "uppercase" }}
                  >
                    {label}
                  </Typography>
                  <Typography component="div" sx={{ mt: 1 }}>
                    {value}
                  </Typography>
                </Box>
              ))}
            </Box>
          </Card>
          <Card>
            <SectionTitle title="Historial de sesiones (últimos 30 días)" />
            <DataTable
              columns={columns}
              rows={data?.sessions?.items || []}
              loading={!data && !error}
              rowSx={(r) => (r.current ? { bgcolor: colors.selected } : {})}
              emptyTitle="Aún no hay sesiones registradas"
              emptySubtitle="Los accesos registrados aparecerán aquí."
            />
            <Button sx={{ mt: 2 }} onClick={() => setModal("history")}>
              Ver historial completo
            </Button>
          </Card>
          <Card>
            <SectionTitle title="Seguridad" />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <Button
                variant="outlined"
                onClick={() => {
                  setCurrent("");
                  setPassword("");
                  setConfirm("");
                  setModal("password");
                }}
              >
                Cambiar contraseña
              </Button>
              <Button
                variant="outlined"
                color="error"
                onClick={() => setModal("revoke")}
              >
                Cerrar otras sesiones
              </Button>
            </Stack>
          </Card>
          {window.VigilaTehBridge && (
            <Card>
              <SectionTitle title="Rastreo de este dispositivo" />
              <Alert
                severity={locationStatus === "granted" ? "success" : "info"}
                sx={{ mb: 2 }}
              >
                {
                  {
                    granted: "Permiso de ubicación concedido: todo el tiempo.",
                    foreground_denied:
                      "Ubicación precisa pendiente. Toca Activar rastreo para concederla.",
                    background_pending:
                      "Ubicación todo el tiempo pendiente. Ve a Ajustes → Permisos → Ubicación → Permitir todo el tiempo. El permiso de batería es independiente.",
                    update_required:
                      "Actualiza a VigilaTeh 1.0.1 para consultar los permisos.",
                    unavailable:
                      "No se pudo consultar el permiso de ubicación.",
                    checking: "Comprobando permiso de ubicación…",
                  }[locationStatus]
                }
              </Alert>
              <Typography sx={{ mb: 2 }}>
                Al desactivarlo se detiene el envío de ubicación. Las posiciones
                ya enviadas permanecen hasta su eliminación manual.
              </Typography>
              <Button
                variant="outlined"
                color="error"
                onClick={() =>
                  execute(async () => {
                    await window.VigilaTehBridge.revokeTracking();
                    toast("Rastreo desactivado", "success");
                  })
                }
              >
                Desactivar rastreo de este dispositivo
              </Button>
              <Button
                sx={{ ml: 2 }}
                onClick={() =>
                  execute(() =>
                    window.VigilaTehBridge.requestTrackingPermission(),
                  )
                }
              >
                Activar rastreo
              </Button>
            </Card>
          )}
          <Card variant="outlined" sx={{ borderColor: colors.errorBorder }}>
            <Typography variant="h3" color="error" sx={{ mb: 2 }}>
              Zona de peligro
            </Typography>
            <Button
              color="error"
              variant="contained"
              onClick={() => setModal("logout")}
            >
              Cerrar sesión
            </Button>
          </Card>
        </Stack>
        <Modal
          open={modal === "profile"}
          onClose={busy ? undefined : () => setModal("")}
          title="Editar perfil"
          actions={
            <>
              <Button onClick={() => setModal("")}>Cancelar</Button>
              <Button
                disabled={
                  busy ||
                  !name.trim() ||
                  (Boolean(phone.trim()) &&
                    !/^\+?[1-9]\d{7,14}$/.test(phone.trim()))
                }
                variant="contained"
                onClick={() =>
                  execute(async () => {
                    const saved = await api(
                      "/api/account/profile",
                      { name, phone: phone.trim() },
                      "PUT",
                    );
                    dispatch(sessionActions.updateUser(saved));
                    toast("Perfil actualizado");
                  })
                }
              >
                Guardar cambios
              </Button>
            </>
          }
        >
          <TextField
            fullWidth
            sx={{ mt: 1 }}
            label="Nombre"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <TextField
            fullWidth
            type="tel"
            sx={{ mt: 2 }}
            label="Teléfono"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="tel"
            error={
              Boolean(phone.trim()) && !/^\+?[1-9]\d{7,14}$/.test(phone.trim())
            }
            helperText="Formato internacional: +52 y diez dígitos. Aquí recibirás la prueba de recordatorios."
            slotProps={{ htmlInput: { maxLength: 16 } }}
          />
          <Typography color="text.secondary" sx={{ mt: 2 }}>
            El email permanece sin cambios.
          </Typography>
        </Modal>
        <Modal
          open={modal === "password"}
          onClose={busy ? undefined : () => setModal("")}
          title="Cambiar contraseña"
          actions={
            <>
              <Button onClick={() => setModal("")}>Cancelar</Button>
              <Button
                variant="contained"
                disabled={
                  busy ||
                  !current ||
                  !strongPassword(password) ||
                  password !== confirm
                }
                onClick={() =>
                  execute(async () => {
                    await api("/api/account/password", {
                      currentPassword: current,
                      password,
                    });
                    setCurrent("");
                    setPassword("");
                    setConfirm("");
                    toast("Contraseña actualizada");
                  })
                }
              >
                Cambiar contraseña
              </Button>
            </>
          }
        >
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              type="password"
              autoComplete="current-password"
              label="Contraseña actual"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
            <TextField
              type="password"
              autoComplete="new-password"
              label="Nueva contraseña"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <PasswordStrength value={password} />
            <TextField
              type="password"
              autoComplete="new-password"
              label="Confirmar nueva contraseña"
              value={confirm}
              error={Boolean(confirm) && password !== confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </Stack>
        </Modal>
        <Modal
          open={modal === "revoke"}
          onClose={busy ? undefined : () => setModal("")}
          title="Cerrar otras sesiones"
          actions={
            <>
              <Button disabled={busy} onClick={() => setModal("")}>
                Cancelar
              </Button>
              <Button
                disabled={busy}
                variant="contained"
                color="error"
                onClick={() =>
                  execute(async () => {
                    await api("/api/billing/auth/revoke-others", {});
                    toast(
                      "Sesiones cerradas. Los dispositivos desconectados deberán volver a iniciar sesión.",
                    );
                  })
                }
              >
                Cerrar otras sesiones
              </Button>
            </>
          }
        >
          <Alert severity="warning">
            Las conexiones en tiempo real pueden tardar hasta 60 segundos en
            cerrarse completamente.
          </Alert>
        </Modal>
        <Modal
          open={modal === "logout"}
          onClose={() => setModal("")}
          title="Cerrar sesión"
          actions={
            <>
              <Button onClick={() => setModal("")}>Cancelar</Button>
              <Button
                color="error"
                variant="contained"
                onClick={() => execute(() => logout(user, dispatch, navigate))}
              >
                Cerrar sesión
              </Button>
            </>
          }
        >
          <Typography>Vas a salir de VigilaTeh en este navegador.</Typography>
        </Modal>
        <Modal
          open={modal === "history"}
          onClose={() => setModal("")}
          title="Historial completo · 30 días"
          size="lg"
        >
          <DataTable
            columns={columns}
            rows={history.items}
            total={history.total}
            page={page}
            onPageChange={setPage}
            rowSx={(r) => (r.current ? { bgcolor: colors.selected } : {})}
          />
        </Modal>
        <Modal
          open={Boolean(detail)}
          onClose={() => setDetail(null)}
          title="Detalle del acceso"
        >
          <Typography sx={{ overflowWrap: "anywhere" }}>
            {detail?.user_agent || "No hay información de navegador."}
          </Typography>
        </Modal>
      </Box>
    </SectionLayout>
  );
}

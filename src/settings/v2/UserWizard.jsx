import WizardStepper from "../../common/components/v2/WizardStepper";
import { colors } from "../../common/theme/v2/tokens";
import { useEffect, useState, useMemo } from "react";
import { useSelector } from "react-redux";
import dayjs from "dayjs";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  IconButton,
  MenuItem,
  Radio,
  Stack,
  TextField,
  Typography,
  InputAdornment,
} from "@mui/material";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import ShieldOutlined from "@mui/icons-material/ShieldOutlined";
import PersonOutline from "@mui/icons-material/PersonOutlined";
import GroupsOutlined from "@mui/icons-material/GroupsOutlined";
import Modal from "../../common/components/v2/Modal";
import Card from "../../common/components/v2/Card";
import DataTable from "../../common/components/v2/DataTable";
import { useToast } from "../../common/components/v2/Toast";
import PasswordStrength from "./PasswordStrength";
import { api, strongPassword } from "./api";
import useCurrentRole from "../../common/auth/useCurrentRole";
const roles = [
  ["ADMIN", "Administrador", "Control total de la plataforma", ShieldOutlined],
  [
    "MANAGER",
    "Manager",
    "Gestiona la operación de los vehículos asignados",
    GroupsOutlined,
  ],
  ["VIEWER", "Viewer", "Consulta la flota y sus reportes", PersonOutline],
];
const globals = [
  [
    "commands",
    "Enviar comandos",
    "Permite acciones sobre vehículos habilitados",
  ],
  ["reports", "Ver reportes", "Consulta eventos, geocercas y viajes"],
  ["geofences", "Editar geocercas", "Permite crear y modificar zonas"],
  ["export", "Exportar datos", "Muestra opciones de exportación de reportes"],
];
export default function UserWizard({
  user,
  permissionsOnly = false,
  onClose,
  onSaved,
}) {
  const { isSuperAdmin } = useCurrentRole();
  const toast = useToast(),
    deviceItems = useSelector((s) => s.devices.items);
  const devices = useMemo(() => Object.values(deviceItems), [deviceItems]);
  const [step, setStep] = useState(permissionsOnly ? 1 : 0),
    [name, setName] = useState(user?.name || ""),
    [email, setEmail] = useState(user?.email || ""),
    [phone, setPhone] = useState(user?.phone || ""),
    [resetPassword, setResetPassword] = useState(false),
    [password, setPassword] = useState(""),
    [confirmation, setConfirmation] = useState(""),
    [show, setShow] = useState(false),
    [role, setRole] = useState(
      user?.administrator
        ? "ADMIN"
        : user?.attributes?.tenant_role || user?.attributes?.role || "VIEWER",
    ),
    [selected, setSelected] = useState({}),
    [global, setGlobal] = useState({
      commands: false,
      reports: true,
      geofences: false,
      export: true,
    }),
    [kind, setKind] = useState("monthly"),
    [expires, setExpires] = useState(
      () =>
        user?.expirationTime?.slice(0, 10) ||
        dayjs().add(1, "month").format("YYYY-MM-DD"),
    ),
    [plans, setPlans] = useState([]),
    [plan, setPlan] = useState(""),
    [notes, setNotes] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [createdId, setCreatedId] = useState(null),
    [success, setSuccess] = useState(false);
  useEffect(() => {
    api("/api/billing/plans")
      .then((v) => {
        setPlans(v);
        setPlan(String(user?.subscription?.plan_id || v[0]?.id || ""));
      })
      .catch((e) => setError(e.message));
    if (user)
      api("/api/admin/users/" + user.id + "/permissions")
        .then((v) => {
          setSelected(
            Object.fromEntries(
              v.devices.map((d) => [d.id, d.canCommand ? "command" : "read"]),
            ),
          );
          setGlobal(v.global);
        })
        .catch((e) => setError(e.message));
  }, [user]);
  const validBasics =
    Boolean(name.trim()) &&
    /^\S+@\S+\.\S+$/.test(email) &&
    (!phone.trim() || /^\+?[1-9]\d{7,14}$/.test(phone.trim())) &&
    ((Boolean(user) && !resetPassword) ||
      (strongPassword(password) && password === confirmation));
  const validFinal =
    Boolean(plan) &&
    (kind === "permanent" ||
      (Boolean(expires) &&
        dayjs(expires).isValid() &&
        dayjs(expires).endOf("day").isAfter(dayjs())));
  const generate = () => {
    const chars =
      "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#";
    const values = crypto.getRandomValues(new Uint32Array(16));
    const value =
      "Aa9!" + Array.from(values, (v) => chars[v % chars.length]).join("");
    setPassword(value);
    setConfirmation(value);
  };
  const changeKind = (value) => {
    setKind(value);
    setExpires(
      value === "permanent"
        ? ""
        : dayjs()
            .add(
              value === "trial" ? 7 : 1,
              value === "trial" ? "day" : value === "annual" ? "year" : "month",
            )
            .format("YYYY-MM-DD"),
    );
  };
  const submit = async () => {
    setBusy(true);
    setError("");
    let uid = user?.id || createdId;
    try {
      if (!permissionsOnly) {
        if (!uid) {
          const created = await api("/api/admin/users", {
            name,
            email,
            phone: phone.trim(),
            password,
            role,
          });
          uid = created.id;
          setCreatedId(uid);
        } else
          await api(
            "/api/admin/users/" + uid,
            {
              name,
              email,
              phone: phone.trim(),
              ...(resetPassword ? { password } : {}),
              role,
              expirationDate: kind === "permanent" ? null : expires,
            },
            "PUT",
          );
      }
      await api("/api/admin/users/" + uid + "/permissions", {
        devices: Object.entries(selected).map(([id, value]) => ({
          id: Number(id),
          canCommand: value === "command",
        })),
        global,
      });
      if (!permissionsOnly)
        await api("/api/admin/users/" + uid + "/subscription", {
          planId: Number(plan),
          expirationDate: kind === "permanent" ? null : expires,
          notes,
        });
      setSuccess(true);
      toast(user ? "Usuario actualizado" : "Usuario creado");
    } catch (e) {
      setError(
        (uid && !user
          ? "La cuenta quedó deshabilitada hasta completar la configuración. Puedes reintentar. "
          : "") + e.message,
      );
    } finally {
      setBusy(false);
    }
  };
  const summary = (
    <Card variant="outlined">
      <Typography fontWeight={600}>{name || "Nuevo usuario"}</Typography>
      <Typography color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
        {email} · {phone || "Sin teléfono configurado"}
      </Typography>
      <Typography color="text.secondary">
        {plans.find((p) => String(p.id) === plan)?.name || "Sin plan"} ·{" "}
        {kind === "permanent" ? "Sin vencimiento" : expires} ·{" "}
        {Object.keys(selected).length} vehículos
      </Typography>
    </Card>
  );
  return (
    <Modal
      open
      onClose={busy ? undefined : onClose}
      title={
        success
          ? "Configuración completada"
          : permissionsOnly
            ? "Vehículos y permisos"
            : user
              ? "Editar usuario"
              : "Nuevo usuario"
      }
      size="md"
      actions={
        success ? (
          <>
            <Button
              onClick={() => {
                setPassword("");
                setConfirmation("");
                onSaved();
              }}
            >
              Cerrar
            </Button>
            {!user && (
              <Button
                variant="contained"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      email + "\n" + password,
                    );
                    toast("Credenciales copiadas");
                  } catch {
                    toast("El navegador no permitió copiar", "error");
                  }
                }}
              >
                Copiar credenciales
              </Button>
            )}
          </>
        ) : (
          <>
            <Button disabled={busy} onClick={onClose}>
              Cancelar
            </Button>
            {!permissionsOnly && step > 0 && (
              <Button disabled={busy} onClick={() => setStep((v) => v - 1)}>
                Atrás
              </Button>
            )}
            <Button
              variant="contained"
              disabled={
                busy ||
                (step === 0 && !validBasics) ||
                (step === 2 && !validFinal)
              }
              onClick={
                permissionsOnly || step === 2
                  ? submit
                  : () => setStep((v) => v + 1)
              }
            >
              {busy
                ? "Guardando…"
                : permissionsOnly
                  ? "Guardar permisos"
                  : step === 2
                    ? user
                      ? "Guardar usuario"
                      : "Crear usuario"
                    : "Siguiente"}
            </Button>
          </>
        )
      }
    >
      {success ? (
        <Stack spacing={3}>
          <Alert severity="success">
            {user
              ? "Cambios guardados."
              : "El usuario ya tiene acceso con los permisos asignados."}
          </Alert>
          {summary}
          {!user && (
            <Typography color="text.secondary">
              Comparte las credenciales por un canal seguro. La contraseña no se
              vuelve a mostrar al cerrar.
            </Typography>
          )}
        </Stack>
      ) : (
        <>
          {!permissionsOnly && (
            <WizardStepper
              activeStep={step}
              steps={[
                "Datos básicos",
                "Vehículos y permisos",
                "Duración y plan",
              ]}
            />
          )}
          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}
          {step === 0 && (
            <Stack spacing={2}>
              <TextField
                label="Nombre completo"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
              />
              <TextField
                type="email"
                label="Email"
                value={email}
                disabled={busy}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="off"
              />
              <TextField
                type="tel"
                label="Teléfono"
                value={phone}
                disabled={busy}
                onChange={(e) => setPhone(e.target.value)}
                autoComplete="tel"
                error={
                  Boolean(phone.trim()) &&
                  !/^\+?[1-9]\d{7,14}$/.test(phone.trim())
                }
                helperText="Formato internacional: +52 y diez dígitos. Se usa para avisos de WhatsApp."
                slotProps={{ htmlInput: { maxLength: 16 } }}
              />
              {user && (
                <Button
                  variant="outlined"
                  onClick={() => {
                    setResetPassword(!resetPassword);
                    setPassword("");
                    setConfirmation("");
                  }}
                >
                  {resetPassword
                    ? "Cancelar cambio de contraseña"
                    : "Cambiar contraseña"}
                </Button>
              )}
              {(!user || resetPassword) && (
                <>
                  <TextField
                    type={show ? "text" : "password"}
                    label="Contraseña temporal"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    slotProps={{
                      input: {
                        endAdornment: (
                          <InputAdornment position="end">
                            <IconButton
                              aria-label="Mostrar contraseña"
                              onClick={() => setShow((v) => !v)}
                            >
                              <VisibilityOutlined />
                            </IconButton>
                          </InputAdornment>
                        ),
                      },
                    }}
                  />
                  <Button variant="outlined" onClick={generate}>
                    Generar aleatoria
                  </Button>
                  <PasswordStrength value={password} />
                  <TextField
                    type="password"
                    label="Confirmar contraseña"
                    value={confirmation}
                    onChange={(e) => setConfirmation(e.target.value)}
                    error={Boolean(confirmation) && confirmation !== password}
                  />
                </>
              )}
              <Typography variant="h3" sx={{ mt: 1 }}>
                Rol
              </Typography>
              {roles
                .filter(([value]) => isSuperAdmin || value !== "ADMIN")
                .map(([value, label, description, Icon]) => (
                  <Card
                    key={value}
                    variant="outlined"
                    padding={2}
                    sx={{
                      borderColor: role === value ? "primary.main" : "divider",
                      bgcolor:
                        role === value ? colors.selected : "background.paper",
                    }}
                  >
                    <FormControlLabel
                      control={
                        <Radio
                          checked={role === value}
                          onChange={() => setRole(value)}
                        />
                      }
                      label={
                        <Stack
                          direction="row"
                          spacing={2}
                          sx={{ alignItems: "center" }}
                        >
                          <Avatar
                            sx={{
                              bgcolor: colors.selected,
                              color: "primary.main",
                            }}
                          >
                            <Icon />
                          </Avatar>
                          <Box>
                            <Typography fontWeight={600}>{label}</Typography>
                            <Typography variant="body2" color="text.secondary">
                              {description}
                            </Typography>
                          </Box>
                        </Stack>
                      }
                    />
                  </Card>
                ))}
            </Stack>
          )}
          {step === 1 && (
            <Stack spacing={3}>
              <Typography variant="h3">Vehículos asignados</Typography>
              <Stack direction="row" spacing={2}>
                <Button
                  onClick={() =>
                    setSelected(
                      Object.fromEntries(devices.map((d) => [d.id, "read"])),
                    )
                  }
                >
                  Seleccionar todos
                </Button>
                <Button onClick={() => setSelected({})}>Ninguno</Button>
              </Stack>
              <DataTable
                rows={devices}
                columns={[
                  {
                    key: "selected",
                    label: "Asignar",
                    render: (d) => (
                      <Checkbox
                        checked={d.id in selected}
                        onChange={(e) =>
                          setSelected((v) => {
                            const next = { ...v };
                            if (e.target.checked) next[d.id] = "read";
                            else delete next[d.id];
                            return next;
                          })
                        }
                        slotProps={{
                          input: { "aria-label": "Asignar " + d.name },
                        }}
                      />
                    ),
                  },
                  { key: "name", label: "Vehículo" },
                  {
                    key: "access",
                    label: "Acceso",
                    render: (d) =>
                      d.id in selected ? (
                        <TextField
                          select
                          size="small"
                          value={selected[d.id]}
                          onChange={(e) =>
                            setSelected((v) => ({
                              ...v,
                              [d.id]: e.target.value,
                            }))
                          }
                        >
                          <MenuItem value="read">Solo lectura</MenuItem>
                          <MenuItem value="command">
                            Lectura + comandos
                          </MenuItem>
                        </TextField>
                      ) : null,
                  },
                ]}
                emptyTitle="Sin dispositivos"
                emptySubtitle="No hay vehículos disponibles para asignar."
              />
              <Typography variant="h3">Permisos globales</Typography>
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                  gap: 2,
                }}
              >
                {globals.map(([key, label, description]) => (
                  <Card key={key} variant="outlined" padding={2}>
                    <FormControlLabel
                      control={
                        <Checkbox
                          checked={global[key]}
                          onChange={(e) =>
                            setGlobal((v) => ({
                              ...v,
                              [key]: e.target.checked,
                            }))
                          }
                        />
                      }
                      label={
                        <>
                          <Typography fontWeight={600}>{label}</Typography>
                          <Typography variant="body2" color="text.secondary">
                            {description}
                          </Typography>
                        </>
                      }
                    />
                  </Card>
                ))}
              </Box>
            </Stack>
          )}
          {step === 2 && (
            <Stack spacing={3}>
              <Typography variant="h3">Duración de la cuenta</Typography>
              <Box
                sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}
              >
                {[
                  ["trial", "Trial 7 días"],
                  ["monthly", "Mensual"],
                  ["annual", "Anual"],
                  ["permanent", "Permanente"],
                ].map(([value, label]) => (
                  <Card key={value} variant="outlined" padding={1}>
                    <FormControlLabel
                      control={
                        <Radio
                          checked={kind === value}
                          onChange={() => changeKind(value)}
                        />
                      }
                      label={label}
                    />
                  </Card>
                ))}
              </Box>
              <TextField
                type="date"
                label="Fecha de vencimiento"
                value={expires}
                disabled={kind === "permanent"}
                onChange={(e) => setExpires(e.target.value)}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <TextField
                select
                label="Plan"
                value={plan}
                onChange={(e) => setPlan(e.target.value)}
              >
                {plans.map((p) => (
                  <MenuItem key={p.id} value={String(p.id)}>
                    {p.name}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                multiline
                minRows={3}
                label="Notas internas"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                slotProps={{ htmlInput: { maxLength: 2000 } }}
              />
              {summary}
            </Stack>
          )}
        </>
      )}
    </Modal>
  );
}

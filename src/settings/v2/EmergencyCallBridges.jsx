import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControl,
  InputLabel,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import Card from "../../common/components/v2/Card";
import SectionTitle from "../../common/components/v2/SectionTitle";
import useCurrentRole from "../../common/auth/useCurrentRole";
import { api } from "./api";

export default function EmergencyCallBridges() {
  const { isSuperAdmin } = useCurrentRole();
  const [tenants, setTenants] = useState([]),
    [bridges, setBridges] = useState([]),
    [tenantId, setTenantId] = useState(""),
    [senderNumber, setSenderNumber] = useState(""),
    [senderDirty, setSenderDirty] = useState(false),
    [pairingCode, setPairingCode] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const selectedBridge = useMemo(
    () => bridges.find((bridge) => bridge.tenantId === Number(tenantId)),
    [bridges, tenantId],
  );
  const refresh = useCallback(async () => {
    const value = await api("/api/emergency-calls/bridges");
    setBridges(value.items || []);
    return value.items || [];
  }, []);
  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [bridgeItems, tenantResult] = await Promise.all([
          api("/api/emergency-calls/bridges"),
          isSuperAdmin ? api("/api/super/tenants") : Promise.resolve(null),
        ]);
        if (!active) return;
        setBridges(bridgeItems.items || []);
        const availableTenants = tenantResult?.items || [];
        setTenants(availableTenants);
        if (isSuperAdmin && availableTenants.length)
          setTenantId((current) => current || String(availableTenants[0].id));
        else if (!isSuperAdmin && bridgeItems.items?.[0])
          setTenantId(String(bridgeItems.items[0].tenantId));
      } catch (e) {
        if (active) setError(e.message);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [isSuperAdmin]);
  useEffect(() => {
    if (!senderDirty) setSenderNumber(selectedBridge?.senderNumber || "");
  }, [selectedBridge, senderDirty]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState !== "hidden") void refresh().catch(() => {});
    }, 20000);
    return () => clearInterval(timer);
  }, [refresh]);

  const body = () => ({
    ...(isSuperAdmin ? { tenantId: Number(tenantId) } : {}),
  });
  const save = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api("/api/emergency-calls/bridges", {
        ...body(),
        senderNumber,
      });
      if (!isSuperAdmin && result.bridge?.tenantId)
        setTenantId(String(result.bridge.tenantId));
      setSenderDirty(false);
      await refresh();
      setNotice("Número emisor guardado.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const generateCode = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const value = await api(
        "/api/emergency-calls/bridges/pairing-code",
        body(),
      );
      setPairingCode(value.code);
      setNotice("El código vence en 10 minutos y solo se muestra ahora.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const testCall = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api("/api/emergency-calls/bridges/test", body());
      setNotice("Llamada de prueba enviada a la cola del puente.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <CircularProgress />;
  return (
    <Stack spacing={2}>
      {error && <Alert severity="error">{error}</Alert>}
      {notice && <Alert severity="info">{notice}</Alert>}
      <Card>
        <Stack spacing={2}>
          <SectionTitle title="Llamadas emisor" />
          {isSuperAdmin && (
            <FormControl fullWidth>
              <InputLabel id="emergency-bridge-tenant-label">
                Empresa
              </InputLabel>
              <Select
                labelId="emergency-bridge-tenant-label"
                label="Empresa"
                value={tenantId}
                onChange={(event) => {
                  setTenantId(event.target.value);
                  setPairingCode("");
                  setSenderDirty(false);
                }}
              >
                {tenants.map((tenant) => (
                  <MenuItem key={tenant.id} value={String(tenant.id)}>
                    {tenant.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          )}
          <TextField
            label="Número de la SIM emisora"
            value={senderNumber}
            onChange={(event) => {
              setSenderDirty(true);
              setSenderNumber(event.target.value);
            }}
            placeholder="+52 55 1234 5678"
            inputProps={{ inputMode: "tel", maxLength: 20 }}
          />
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
            <Button
              variant="contained"
              disabled={
                busy || (isSuperAdmin && !tenantId) || !senderNumber.trim()
              }
              onClick={save}
            >
              GUARDAR NÚMERO
            </Button>
            <Button disabled={busy || !selectedBridge} onClick={generateCode}>
              GENERAR CÓDIGO DE VINCULACIÓN
            </Button>
            <Button
              disabled={busy || !selectedBridge?.online}
              onClick={testCall}
            >
              LLAMADA DE PRUEBA
            </Button>
          </Stack>
          <Alert severity={selectedBridge?.online ? "success" : "warning"}>
            {selectedBridge?.online
              ? "Puente en línea"
              : selectedBridge
                ? "Puente desconectado"
                : "Configura el número y vincula un celular Android"}
          </Alert>
          {pairingCode && (
            <Alert severity="warning">
              <Typography variant="body2">
                Escribe este código en la app Android:
              </Typography>
              <Typography
                variant="h5"
                sx={{ fontWeight: 700, letterSpacing: 2 }}
              >
                {pairingCode}
              </Typography>
            </Alert>
          )}
          <Typography variant="body2" color="text.secondary">
            Instala la app puente en el Android dedicado, concede los permisos
            de llamadas y mantenlo conectado a corriente y datos móviles.
          </Typography>
        </Stack>
      </Card>
      {isSuperAdmin && (
        <Card>
          <SectionTitle title="Puentes vinculados en la plataforma" />
          {bridges.length ? (
            <List dense>
              {bridges.map((bridge) => (
                <ListItem key={bridge.tenantId} divider>
                  <ListItemText
                    primary={bridge.tenantName}
                    secondary={bridge.senderNumber}
                  />
                  <Chip
                    color={bridge.online ? "success" : "default"}
                    label={bridge.online ? "En línea" : "Desconectado"}
                    size="small"
                  />
                </ListItem>
              ))}
            </List>
          ) : (
            <Box sx={{ py: 1 }}>
              <Typography color="text.secondary">
                Todavía no hay puentes configurados.
              </Typography>
            </Box>
          )}
        </Card>
      )}
    </Stack>
  );
}

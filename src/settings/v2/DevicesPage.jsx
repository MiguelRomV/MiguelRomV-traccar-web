import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  Stack,
  Slider,
  Typography,
} from "@mui/material";
import Check from "@mui/icons-material/Check";
import EditOutlined from "@mui/icons-material/EditOutlined";
import PageLayout from "../../common/components/PageLayout";
import PageHeader from "../../common/components/v2/PageHeader";
import DataTable from "../../common/components/v2/DataTable";
import SettingsMenu from "../components/SettingsMenu";
import { useToast } from "../../common/components/v2/Toast";
import fetchOrThrow from "../../common/util/fetchOrThrow";
import { devicesActions } from "../../store";
import {
  normalizeVehicleColor,
  normalizeVehicleType,
  normalizeVehicleSize,
  vehicleSizes,
  vehicleColors,
  vehicleDataUrl,
  vehicleTypes,
} from "../../map/core/vehicleIcons";

export const vehicleLabels = {
  sedan: "Sedán",
  pickup: "Pickup",
  "moto-sport": "Moto deportiva",
  "moto-box": "Moto de reparto",
  "truck-box": "Camión de carga",
  "truck-dump": "Volteo",
  bus: "Autobús",
  "truck-trailer": "Tractocamión",
  crane: "Grúa",
  excavator: "Excavadora",
  bulldozer: "Bulldozer",
  grader: "Motoniveladora",
  "mining-truck": "Camión minero",
};
const colorNames = [
  "Azul",
  "Rojo",
  "Verde",
  "Naranja",
  "Gris",
  "Negro",
  "Blanco",
];
const appearance = (device) => ({
  type: normalizeVehicleType(device.attributes?.vehicleType || device.category),
  color: normalizeVehicleColor(device.attributes?.vehicleColor),
  size: normalizeVehicleSize(device.attributes?.vehicleSize),
});
const sizeNames = ["Muy pequeño", "Pequeño", "Normal", "Grande", "Muy grande"];
const sizeLabel = (size) =>
  `${sizeNames[vehicleSizes.indexOf(size)]} (${size === 1 ? "1.0" : size}×)`;

export default function DevicesPage() {
  const devices = useSelector((s) => s.devices.items),
    positions = useSelector((s) => s.session.positions),
    loaded = useSelector((s) => s.devices.loaded);
  const dispatch = useDispatch(),
    toast = useToast();
  const [editing, setEditing] = useState(null),
    [type, setType] = useState("sedan"),
    [color, setColor] = useState(vehicleColors[0]),
    [size, setSize] = useState(1),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const open = (device) => {
    const value = appearance(device);
    setType(value.type);
    setColor(value.color);
    setSize(value.size);
    setEditing(device);
    setError("");
  };
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const list = await (
        await fetchOrThrow(`/api/devices?id=${editing.id}`)
      ).json();
      const latest = list.find((d) => d.id === editing.id);
      if (!latest) throw new Error("El dispositivo ya no está disponible");
      const response = await fetchOrThrow(`/api/devices/${editing.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...latest,
          attributes: {
            ...latest.attributes,
            vehicleType: type,
            vehicleColor: color,
            vehicleSize: size,
          },
        }),
      });
      dispatch(devicesActions.update([await response.json()]));
      toast("Apariencia actualizada");
      setEditing(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const icon = (device, size = 40) => {
    const value = appearance(device);
    return (
      <Box
        component="img"
        alt={vehicleLabels[value.type]}
        src={vehicleDataUrl(value.type, value.color)}
        sx={{ width: size, height: size }}
      />
    );
  };
  return (
    <PageLayout
      menu={<SettingsMenu />}
      breadcrumbs={["settingsTitle", "deviceTitle"]}
    >
      <Box sx={{ p: { xs: 2, md: 5 } }}>
        <PageHeader
          title="Dispositivos"
          subtitle="Personaliza el icono y color de cada vehículo"
        />
        <DataTable
          rows={Object.values(devices)}
          loading={!loaded}
          onRowClick={open}
          rowSx={() => ({ cursor: "pointer" })}
          emptyTitle="Sin dispositivos"
          columns={[
            {
              key: "name",
              label: "Vehículo",
              sortable: true,
              render: (d) => (
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ alignItems: "center" }}
                >
                  {icon(d)}
                  <Typography>{d.name}</Typography>
                </Stack>
              ),
            },
            {
              key: "type",
              label: "Tipo",
              render: (d) => vehicleLabels[appearance(d).type],
            },
            {
              key: "color",
              label: "Color",
              render: (d) => (
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ alignItems: "center" }}
                >
                  <Box
                    sx={{
                      bgcolor: appearance(d).color,
                      width: 18,
                      height: 18,
                      borderRadius: "50%",
                      border: "1px solid",
                      borderColor: "divider",
                    }}
                  />{" "}
                  <Typography variant="caption">
                    {appearance(d).color}
                  </Typography>
                </Stack>
              ),
            },
            {
              key: "lastUpdate",
              label: "Última posición",
              render: (d) =>
                positions[d.id]?.fixTime
                  ? new Date(positions[d.id].fixTime).toLocaleString()
                  : "Sin posición",
            },
            {
              key: "status",
              label: "Estado",
              render: (d) =>
                ({
                  online: "En línea",
                  offline: "Sin señal",
                  unknown: "Desconocido",
                })[d.status] || "Desconocido",
            },
            {
              key: "actions",
              label: "Acciones",
              render: (d) => (
                <Button
                  startIcon={<EditOutlined />}
                  onClick={(e) => {
                    e.stopPropagation();
                    open(d);
                  }}
                >
                  Editar apariencia
                </Button>
              ),
            },
          ]}
        />
      </Box>
      <Dialog
        open={Boolean(editing)}
        onClose={() => !busy && setEditing(null)}
        fullWidth
        maxWidth={false}
        slotProps={{ paper: { sx: { maxWidth: 640 } } }}
      >
        <DialogTitle>Editar apariencia · {editing?.name}</DialogTitle>
        <DialogContent>
          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}
          <Typography component="h3" variant="subtitle2" sx={{ mb: 1 }}>
            Tipo de vehículo
          </Typography>
          <Box
            role="radiogroup"
            aria-label="Tipo de vehículo"
            sx={{
              display: "grid",
              gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
              gap: 1,
            }}
          >
            {vehicleTypes.map((value) => (
              <Box
                key={value}
                component="button"
                role="radio"
                aria-checked={type === value}
                aria-label={vehicleLabels[value]}
                disabled={busy}
                onClick={() => setType(value)}
                sx={{
                  position: "relative",
                  cursor: "pointer",
                  border: "2px solid",
                  borderColor: type === value ? "primary.main" : "divider",
                  bgcolor: type === value ? "#EFF6FF" : "background.paper",
                  borderRadius: 2,
                  p: 1,
                  fontFamily: "inherit",
                }}
              >
                {type === value && (
                  <Check
                    sx={{
                      position: "absolute",
                      right: 4,
                      top: 4,
                      fontSize: 16,
                      color: "primary.main",
                    }}
                  />
                )}
                <Box
                  component="img"
                  src={vehicleDataUrl(value, color)}
                  alt=""
                  sx={{ width: 56, height: 56 }}
                />
                <Typography variant="caption" display="block">
                  {vehicleLabels[value]}
                </Typography>
              </Box>
            ))}
          </Box>
          <Typography component="h3" variant="subtitle2" sx={{ mt: 2, mb: 1 }}>
            Color
          </Typography>
          <Stack
            role="radiogroup"
            aria-label="Color del vehículo"
            direction="row"
            spacing={1.5}
            sx={{ py: 1 }}
          >
            {vehicleColors.map((value, i) => (
              <Box
                component="button"
                key={value}
                role="radio"
                aria-checked={color === value}
                aria-label={colorNames[i]}
                disabled={busy}
                onClick={() => setColor(value)}
                sx={{
                  width: 32,
                  height: 32,
                  bgcolor: value,
                  borderRadius: "50%",
                  cursor: "pointer",
                  border: "2px solid white",
                  boxShadow:
                    color === value
                      ? "0 0 0 2px #1E88FF, 0 0 0 4px white, 0 0 0 5px #1E88FF"
                      : "0 0 0 1px #CBD5E1",
                }}
              />
            ))}
          </Stack>
          <Typography component="h3" variant="subtitle2" sx={{ mt: 2 }}>
            3 · Vista previa
          </Typography>
          <Box
            sx={{
              mt: 2,
              bgcolor: "background.default",
              borderRadius: 3,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-around",
              minHeight: 220,
            }}
          >
            <Box sx={{ textAlign: "center", width: "45%" }}>
              <Box
                component="img"
                alt="Tamaño normal"
                src={vehicleDataUrl(type, color)}
                sx={{ width: 120, height: 120 }}
              />
              <Typography variant="caption" sx={{ display: "block" }}>
                Normal · 1.0×
              </Typography>
            </Box>
            <Box sx={{ textAlign: "center", width: "45%" }}>
              <Box
                component="img"
                alt={`Vista previa: ${vehicleLabels[type]}`}
                src={vehicleDataUrl(type, color)}
                sx={{ width: 120 * size, height: 120 * size }}
              />
              <Typography variant="caption" sx={{ display: "block" }}>
                {sizeLabel(size)}
              </Typography>
            </Box>
          </Box>
          <Typography
            id="vehicle-size-label"
            component="h3"
            variant="subtitle2"
            sx={{ mt: 2 }}
          >
            4 · Tamaño del icono en el mapa
          </Typography>
          <Typography sx={{ mt: 1 }}>Tamaño: {sizeLabel(size)}</Typography>
          <Box sx={{ px: 3, pt: 1, pb: 2 }}>
            <Slider
              aria-labelledby="vehicle-size-label"
              aria-label="Tamaño del icono"
              disabled={busy}
              value={vehicleSizes.indexOf(size)}
              min={0}
              max={4}
              step={1}
              marks={vehicleSizes.map((value, index) => ({
                value: index,
                label: `${value}×`,
              }))}
              getAriaValueText={(value) => sizeLabel(vehicleSizes[value])}
              valueLabelDisplay="auto"
              valueLabelFormat={(value) => sizeLabel(vehicleSizes[value])}
              onChange={(_, value) => setSize(vehicleSizes[value])}
            />
          </Box>
          <Button
            variant="contained"
            fullWidth
            disabled={busy}
            sx={{ mt: 2 }}
            onClick={save}
          >
            {busy ? "Guardando…" : "Guardar"}
          </Button>
          <Button fullWidth disabled={busy} onClick={() => setEditing(null)}>
            Cancelar
          </Button>
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
}

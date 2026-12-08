import { useEffect, useState } from "react";
import { Box, Typography } from "@mui/material";
import VehicleList from "../../notifications/components/VehicleList";
export default function DeviceList({
  devices,
  activeId,
  selectedIds,
  onSelect,
  onToggle,
  position,
}) {
  const device = devices.find((d) => d.id === activeId);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  return (
    <>
      <VehicleList
        devices={devices}
        activeId={activeId}
        selectedIds={selectedIds}
        multiple
        onSelect={onSelect}
        onToggle={onToggle}
      />
      <Box sx={{ p: 2 }}>
        <Typography variant="h6">
          Detalle del dispositivo seleccionado
        </Typography>
        <Typography>{device?.name || "Selecciona un vehículo"}</Typography>
        <Typography>Modelo GPS: {device?.model || "—"}</Typography>
        <Typography>
          Último reporte:{" "}
          {position?.fixTime
            ? "hace " +
              Math.max(
                0,
                Math.floor((now - Date.parse(position.fixTime)) / 60000),
              ) +
              " min"
            : "—"}
        </Typography>
      </Box>
    </>
  );
}

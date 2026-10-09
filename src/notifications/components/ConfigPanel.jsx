import { Box, Typography } from "@mui/material";
export default function ConfigPanel({ name, children }) {
  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h5" sx={{ mb: 2 }}>
        Configuración para: {name || "selecciona un vehículo"}
      </Typography>
      {children}
    </Box>
  );
}

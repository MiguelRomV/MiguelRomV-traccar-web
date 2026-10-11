import { Stack } from "@mui/material";
export default function MirrorVehiclesPanel({ children }) {
  return (
    <Stack
      component="aside"
      aria-label="Vehï¿½culos compartidos"
      spacing={2}
      sx={{
        p: 2,
        bgcolor: "background.paper",
        overflowY: "auto",
        overscrollBehavior: "contain",
        minHeight: 0,
        position: "absolute",
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: 2,
        maxHeight: "38dvh",
        borderRadius: "20px 20px 0 0",
        boxShadow: "0 -4px 20px #0002",
        "@media (min-width:768px)": {
          position: "relative",
          maxHeight: "100%",
          borderRadius: 0,
          boxShadow: "none",
        },
      }}
    >
      {children}
    </Stack>
  );
}

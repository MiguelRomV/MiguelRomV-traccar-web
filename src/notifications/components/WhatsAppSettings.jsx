import { Alert } from "@mui/material";
import WhatsAppConfig from "../WhatsAppConfig";
export default function WhatsAppSettings() {
  return (
    <>
      <Alert severity="info">
        Las preferencias de WhatsApp se comparten entre los vehículos
        seleccionados.
      </Alert>
      <WhatsAppConfig />
    </>
  );
}

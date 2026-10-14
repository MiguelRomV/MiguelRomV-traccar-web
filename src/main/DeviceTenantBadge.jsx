import { useState } from "react";
import { Button, Chip, Stack, Typography } from "@mui/material";
import { useNavigate } from "react-router-dom";
import useCurrentRole from "../common/auth/useCurrentRole";
import Modal from "../common/components/v2/Modal";
const colorFor = (name) =>
  `hsl(${[...name].reduce((hash, c) => (hash * 31 + c.charCodeAt(0)) >>> 0, 0) % 360} 55% 32%)`;
export default function DeviceTenantBadge({ device }) {
  const { isSuperAdmin } = useCurrentRole(),
    navigate = useNavigate();
  const [open, setOpen] = useState(false);
  if (!isSuperAdmin) return null;
  const name = device.tenantName || "Sin empresa";
  return (
    <>
      <Stack direction="row" gap={0.5} flexWrap="wrap">
        <Chip
          label={name}
          size="small"
          onClick={() => setOpen(true)}
          sx={{ bgcolor: colorFor(name), color: "#fff" }}
        />
        {device.clientName && (
          <Chip
            size="small"
            label={device.clientName}
            onClick={() => setOpen(true)}
          />
        )}
      </Stack>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Asignación del vehículo"
        actions={
          <>
            <Button onClick={() => setOpen(false)}>Cerrar</Button>
            <Button
              disabled={!device.tenantId}
              onClick={() => {
                setOpen(false);
                navigate(`/settings/tenants?tenantId=${device.tenantId}`);
              }}
            >
              Ir a Empresa
            </Button>
          </>
        }
      >
        <Stack gap={1}>
          <Typography>Empresa: {name}</Typography>
          <Typography>
            Cliente: {device.clientName || "Sin cliente asignado"}
          </Typography>
          <Typography>
            Usuario owner: {device.ownerUserName || "Sin asignación"}
          </Typography>
          <Typography>
            Fecha de alta:{" "}
            {device.createdAt
              ? new Date(device.createdAt).toLocaleString("es-MX")
              : "No registrada"}
          </Typography>
        </Stack>
      </Modal>
    </>
  );
}

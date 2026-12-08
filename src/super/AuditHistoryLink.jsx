import { Button } from "@mui/material";
import { Link } from "react-router-dom";
export default function AuditHistoryLink({ type, id }) {
  return (
    <Button
      component={Link}
      onClick={(event) => event.stopPropagation()}
      to={
        "/settings/audit?" +
        new URLSearchParams({
          audit_entity: String(id),
          audit_entityType: type,
        })
      }
    >
      Ver historial
    </Button>
  );
}

import { Checkbox, FormControlLabel, FormGroup } from "@mui/material";
import { useTranslation } from "../../common/components/LocalizationProvider";
export const eventTypes = [
  "ignitionOn",
  "ignitionOff",
  "deviceOnline",
  "deviceOffline",
  "geofenceEnter",
  "geofenceExit",
  "alarm",
  "commandResult",
];
export default function SystemAlerts({ value = {}, onChange, disabled }) {
  const t = useTranslation();
  return (
    <FormGroup
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
      }}
    >
      {eventTypes.map((type) => (
        <FormControlLabel
          key={type}
          disabled={disabled}
          control={
            <Checkbox
              checked={Boolean(value[type])}
              onChange={() => onChange(type)}
            />
          }
          label={t("event" + type[0].toUpperCase() + type.slice(1))}
        />
      ))}
    </FormGroup>
  );
}

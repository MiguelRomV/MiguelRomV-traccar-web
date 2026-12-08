import { Box, ButtonBase, Typography } from "@mui/material";
import { durationLabel, eventColors } from "./replayData";
const time = (value) =>
  new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
export default function ReplayTimeline({ positions, items, index, onSelect }) {
  return (
    <Box sx={{ overflowY: "auto", minHeight: 0, flex: 1, px: 2, pb: 2 }}>
      {!items.length && (
        <Typography variant="body2" color="text.secondary" sx={{ py: 3 }}>
          Selecciona un vehículo y un período para explorar sus eventos.
        </Typography>
      )}
      {items.map((item) => {
        const first = positions[item.start],
          last = positions[item.boundary ?? item.end];
        return (
          <ButtonBase
            key={item.id}
            onClick={() => onSelect(item.start)}
            aria-label={`${item.label} ${time(first.fixTime)}`}
            sx={{
              display: "flex",
              width: "100%",
              alignItems: "stretch",
              textAlign: "left",
              borderRadius: 1,
              bgcolor:
                index >= item.start && index <= item.end
                  ? "action.selected"
                  : "transparent",
            }}
          >
            <Box
              sx={{
                width: 22,
                flexShrink: 0,
                position: "relative",
                display: "flex",
                justifyContent: "center",
              }}
            >
              <Box sx={{ width: 2, bgcolor: "divider" }} />
              <Box
                sx={{
                  position: "absolute",
                  top: 18,
                  width: 10,
                  height: 10,
                  borderRadius: "50%",
                  bgcolor: eventColors[item.kind],
                  boxShadow: "0 0 0 4px white",
                }}
              />
            </Box>
            <Box sx={{ p: 1.5, minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {item.label}
                {item.details ? ` · ${item.details}` : ""}
              </Typography>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block" }}
              >
                {time(first.fixTime)}
                {item.end !== item.start ? ` — ${time(last.fixTime)}` : ""}
              </Typography>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block" }}
              >
                {durationLabel(
                  (Date.parse(last.fixTime) - Date.parse(first.fixTime)) / 1000,
                )}
              </Typography>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block" }}
              >
                {first.address ||
                  `${first.latitude.toFixed(5)}, ${first.longitude.toFixed(5)}`}
              </Typography>
            </Box>
          </ButtonBase>
        );
      })}
    </Box>
  );
}

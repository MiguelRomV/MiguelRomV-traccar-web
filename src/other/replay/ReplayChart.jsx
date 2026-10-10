import { Box, Typography } from "@mui/material";
import { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import EmptyState from "../../common/components/v2/EmptyState";
import { eventColors } from "./replayData";
export default function ReplayChart({
  positions,
  index,
  variable = "speed",
  items,
  onSelect,
}) {
  const data = useMemo(() => {
    const step = Math.max(1, Math.ceil(positions.length / 2000));
    return positions
      .filter((_, i) => i % step === 0 || i === positions.length - 1)
      .map((p) => ({
        time: Date.parse(p.fixTime),
        value:
          variable === "speed"
            ? Math.round((p.speed || 0) * 1.852)
            : variable === "altitude"
              ? (p.altitude ?? null)
              : p.attributes?.ignition === undefined
                ? null
                : Number(p.attributes.ignition),
      }));
  }, [positions, variable]);
  if (!data.length)
    return (
      <EmptyState
        title="Sin recorrido seleccionado"
        subtitle="Elige un vehículo y un período para consultar su historial."
      />
    );
  const label = {
      speed: "Velocidad",
      altitude: "Altitud",
      ignition: "Ignición",
    }[variable],
    unit = { speed: "km/h", altitude: "m", ignition: "" }[variable];
  const bands = items.filter((item) =>
    ["moving", "stopped"].includes(item.kind),
  );
  return (
    <Box
      sx={{
        height: "100%",
        minHeight: 180,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <ResponsiveContainer width="100%" height="100%" minHeight={140}>
        <AreaChart
          data={data}
          margin={{ top: 12, right: 20, left: 0, bottom: 0 }}
          onClick={(state) => {
            if (state?.activeLabel != null) onSelect(Number(state.activeLabel));
          }}
        >
          <defs>
            <linearGradient id="replayAreaV3" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#1E88FF" stopOpacity={0.3} />
              <stop offset="1" stopColor="#1E88FF" stopOpacity={0.03} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#E2E8F0" vertical={false} />
          <XAxis
            dataKey="time"
            type="number"
            domain={["dataMin", "dataMax"]}
            minTickGap={60}
            tickFormatter={(v) =>
              new Date(v).toLocaleString([], {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })
            }
            tick={{ fontSize: 11 }}
          />
          <YAxis
            width={60}
            domain={variable === "ignition" ? [0, 1] : [0, "auto"]}
            tick={{ fontSize: 11 }}
          />
          <Tooltip
            labelFormatter={(v) => new Date(v).toLocaleString()}
            formatter={(v) => [
              variable === "ignition" ? (v ? "ON" : "OFF") : `${v} ${unit}`,
              label,
            ]}
          />
          <Area
            type={variable === "ignition" ? "stepAfter" : "linear"}
            dataKey="value"
            stroke="#1E88FF"
            strokeWidth={2}
            fill="url(#replayAreaV3)"
            isAnimationActive={false}
          />
          <ReferenceLine
            x={Date.parse(positions[index].fixTime)}
            stroke="#1E88FF"
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
      <Box
        sx={{
          display: "flex",
          height: 6,
          ml: "60px",
          mr: "20px",
          overflow: "hidden",
          borderRadius: 1,
          position: "relative",
          flexShrink: 0,
        }}
      >
        {bands.map((item) => (
          <Box
            key={item.id}
            title={item.label}
            sx={{
              flex: Math.max(1, item.end - item.start + 1),
              bgcolor: eventColors[item.kind],
            }}
          />
        ))}
        {items
          .filter((item) => item.kind === "ignition")
          .map((item) => (
            <Box
              key={item.id}
              title={item.label}
              sx={{
                position: "absolute",
                top: 0,
                bottom: 0,
                width: 3,
                bgcolor: eventColors.ignition,
                left: `${(item.start / Math.max(1, positions.length - 1)) * 100}%`,
              }}
            />
          ))}
      </Box>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ pl: "60px", pt: 0.5 }}
      >
        En ruta · Detenido · Ignición · Haz clic en el gráfico para ir a ese
        momento
      </Typography>
    </Box>
  );
}

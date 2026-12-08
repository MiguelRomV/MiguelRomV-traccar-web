import { Box, Typography, useMediaQuery } from "@mui/material";
import { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import EmptyState from "../../common/components/v2/EmptyState";
import { durationLabel, eventColors } from "./replayData";
import { buildChartData, chartValue } from "./chartData";
import ArrowUpward from "@mui/icons-material/ArrowUpward";
import ArrowDownward from "@mui/icons-material/ArrowDownward";
const number = (value) =>
  value == null
    ? "—"
    : new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(
        value,
      );
const timestamp = (value) =>
  new Date(value).toLocaleString("es-MX", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
export default function ReplayChart({
  positions,
  index,
  variable = "speed",
  items,
  onSelect,
}) {
  const mobile = useMediaQuery("(max-width: 899px)");
  const shortScreen = useMediaQuery("(max-height: 750px)");
  const chart = useMemo(
    () => buildChartData(positions, variable),
    [positions, variable],
  );
  const { data, minimum, maximum } = chart;
  const current = positions[index] || positions[0];
  const padding = Math.max(
    5,
    ((maximum?.value || 0) - (minimum?.value || 0)) * 0.18,
  );
  const domain =
    variable === "ignition"
      ? [0, 1]
      : variable === "altitude" && minimum
        ? [
            Math.floor(minimum.value - padding),
            Math.ceil(maximum.value + padding),
          ]
        : [0, "auto"];
  if (!data.length)
    return (
      <EmptyState
        title="Sin recorrido seleccionado"
        subtitle="Elige un vehículo y un período para consultar su historial."
      />
    );
  if (variable === "altitude" && chart.validCount < 2)
    return (
      <EmptyState
        title="Este dispositivo no reporta datos de altitud."
        subtitle="El recorrido se mantiene disponible. Se necesitan al menos dos lecturas de altitud distintas de cero."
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
        height: mobile ? "auto" : "100%",
        minHeight: 180,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <Box
        sx={{
          display: mobile ? "contents" : "flex",
          flexWrap: "wrap",
          gap: 1.5,
          px: 2,
          mb: 0.5,
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Typography
          data-testid="chart-current"
          variant="caption"
          sx={{ fontWeight: 700, flexShrink: 0, px: mobile ? 2 : 0, order: 0 }}
        >
          {label}:{" "}
          {variable === "ignition"
            ? chartValue(current, variable) === null
              ? "Sin dato"
              : chartValue(current, variable)
                ? "ON"
                : "OFF"
            : `${number(chartValue(current, variable))} ${unit}`}{" "}
          · {timestamp(current.fixTime)}
        </Typography>
        <Box
          data-testid="chart-metrics"
          sx={{
            display: "flex",
            gap: 1.5,
            flexWrap: "wrap",
            fontSize: 12,
            fontVariantNumeric: "tabular-nums",
            order: mobile ? 2 : undefined,
            px: mobile ? 2 : 0,
            pb: mobile ? 1 : 0,
            flexShrink: 0,
          }}
        >
          {variable === "altitude" ? (
            <>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 0.5,
                  color: "#2E7D32",
                }}
              >
                <ArrowUpward sx={{ fontSize: 16 }} />
                Ascenso Acumulado: +{number(chart.ascent)} m
              </Box>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 0.5,
                  color: "#C62828",
                }}
              >
                <ArrowDownward sx={{ fontSize: 16 }} />
                Descenso Acumulado: -{number(chart.descent)} m
              </Box>
              <span>
                Altitud Máx/Mín: {number(maximum?.value)} m /{" "}
                {number(minimum?.value)} m
              </span>
            </>
          ) : variable === "speed" ? (
            <span>
              Máx: {number(maximum?.value)} km/h · Mín: {number(minimum?.value)}{" "}
              km/h · Promedio: {number(chart.average)} km/h
            </span>
          ) : (
            <span>
              ON: {durationLabel(chart.onSeconds)} · OFF:{" "}
              {durationLabel(chart.offSeconds)}
            </span>
          )}
        </Box>
      </Box>
      <ResponsiveContainer
        width="100%"
        height={mobile ? (shortScreen ? 140 : 180) : "100%"}
        minHeight={140}
        style={{ order: mobile ? 1 : undefined, flexShrink: 0 }}
      >
        <AreaChart
          data={data}
          margin={{
            top: mobile ? 18 : 26,
            right: mobile ? 48 : 64,
            left: mobile ? 0 : 12,
            bottom: mobile ? 4 : 8,
          }}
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
            tickMargin={mobile ? 8 : 18}
            height={mobile ? 32 : 44}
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
            width={mobile ? 62 : 70}
            domain={domain}
            allowDataOverflow
            tickFormatter={(value) =>
              variable === "ignition"
                ? value === 1
                  ? "ON"
                  : value === 0
                    ? "OFF"
                    : ""
                : `${number(value)} ${unit}`
            }
            tick={{ fontSize: 11 }}
          />
          <Tooltip
            labelFormatter={(v) => timestamp(v)}
            formatter={(v) => [
              variable === "ignition"
                ? v
                  ? "ON"
                  : "OFF"
                : `${number(v)} ${unit}`,
              label,
            ]}
          />
          <Area
            type={variable === "ignition" ? "stepAfter" : "linear"}
            dataKey="value"
            stroke="#1E88FF"
            strokeWidth={2}
            connectNulls={false}
            baseValue={variable === "altitude" ? domain[0] : 0}
            fill="url(#replayAreaV3)"
            isAnimationActive={false}
          />
          {variable !== "ignition" && maximum && (
            <ReferenceDot
              x={maximum.time}
              y={maximum.value}
              r={4}
              fill="#1E88FF"
              stroke="white"
              label={{
                value: `Máx: ${number(maximum.value)} ${unit}`,
                position: "top",
                fontSize: 11,
                fill: "#0A192F",
              }}
            />
          )}
          {variable !== "ignition" && minimum && (
            <ReferenceDot
              x={minimum.time}
              y={minimum.value}
              r={4}
              fill="#0A76C4"
              stroke="white"
              label={{
                value: `Mín: ${number(minimum.value)} ${unit}`,
                position: "bottom",
                fontSize: 11,
                fill: "#0A192F",
              }}
            />
          )}
          <ReferenceLine
            x={Date.parse(current.fixTime)}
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
          order: mobile ? 3 : undefined,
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
        sx={{
          pl: "60px",
          pt: 0.5,
          order: mobile ? 4 : undefined,
          flexShrink: 0,
        }}
      >
        En ruta · Detenido · Ignición · Haz clic en el gráfico para ir a ese
        momento
      </Typography>
    </Box>
  );
}

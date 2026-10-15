import { useCallback, useEffect, useState } from "react";
import {
  Autocomplete,
  Button,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { map } from "../../map/core/MapView";
import { normalize } from "../../help/search";
export default function GeorouteAddress({
  label,
  value,
  onChange,
  geofences = [],
  onPick,
}) {
  const [query, setQuery] = useState(value.label || ""),
    [addresses, setAddresses] = useState([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  useEffect(() => {
    if (
      !value.label ||
      (Number.isFinite(value.lat) && Number.isFinite(value.lng))
    )
      setQuery(value.label || "");
  }, [value.label, value.lat, value.lng]);
  const search = useCallback(
    async (explicit, signal) => {
      if (query.trim().length < 3) return;
      setLoading(true);
      try {
        let center = { lat: 18.46, lng: -97.39 };
        if (map?.getCenter) {
          const c = map.getCenter();
          if (c.lat >= 14 && c.lat <= 33 && c.lng >= -119 && c.lng <= -86)
            center = { lat: c.lat, lng: c.lng };
        }
        const params = new URLSearchParams({
          q: query.trim(),
          lat: String(center.lat),
          lng: String(center.lng),
          explicit: explicit ? "1" : "0",
        });
        const r = await fetch("/api/georoutes/search?" + params, {
          signal,
          credentials: "include",
        });
        if (!r.ok) throw new Error("search_unavailable");
        const d = await r.json();
        if (!signal?.aborted) {
          setAddresses(d.items);
          setError("");
        }
      } catch (e) {
        if (e.name !== "AbortError")
          setError(
            "No se pudo buscar. Elige en el mapa o escribe coordenadas.",
          );
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [query],
  );
  useEffect(() => {
    if (query.trim().length < 3) {
      setAddresses([]);
      return undefined;
    }
    if (
      query === value.label &&
      Number.isFinite(value.lat) &&
      Number.isFinite(value.lng)
    )
      return undefined;
    const abort = new AbortController(),
      timer = setTimeout(() => {
        void search(false, abort.signal);
      }, 400);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [query, value.label, value.lat, value.lng, search]);
  const options = [
    ...geofences.filter(
      (g) => !query || normalize(g.label).includes(normalize(query)),
    ),
    ...addresses,
  ];
  return (
    <Stack gap={2}>
      <Autocomplete
        options={options}
        groupBy={(o) => o.group || "Direcciones"}
        getOptionLabel={(o) => o.label || ""}
        getOptionKey={(o) =>
          o.geofenceId ? "g" + o.geofenceId : `${o.lat},${o.lng}`
        }
        filterOptions={(x) => x}
        loading={loading}
        loadingText="Buscando…"
        noOptionsText="Sin resultados. Elige en el mapa o escribe coordenadas."
        inputValue={query}
        onInputChange={(_, v, reason) => {
          setQuery(v);
          if (reason === "input") {
            setAddresses([]);
            onChange({
              ...value,
              label: v,
              lat: "",
              lng: "",
              geofenceId: null,
            });
          }
        }}
        onChange={(_, v) => {
          if (v) {
            onChange({
              lat: v.lat,
              lng: v.lng,
              label: v.label,
              geofenceId: v.geofenceId || null,
            });
            setQuery(v.label);
          }
        }}
        renderInput={(params) => (
          <TextField
            {...params}
            label={label}
            helperText={
              error ||
              "Dirección o geocerca; coordenadas opcionales si eliges un resultado."
            }
          />
        )}
      />
      <Stack direction="row" gap={1} flexWrap="wrap">
        <Button
          disabled={query.trim().length < 3 || loading}
          onClick={() => search(true)}
        >
          Buscar dirección
        </Button>
        {onPick && <Button onClick={onPick}>Elegir en el mapa</Button>}
      </Stack>
      <Stack direction="row" gap={2}>
        {[
          ["lat", "latitud"],
          ["lng", "longitud"],
        ].map(([key, name]) => (
          <TextField
            key={key}
            fullWidth
            label={`${label}: ${name}`}
            type="number"
            value={value[key] ?? ""}
            onChange={(e) =>
              onChange({
                ...value,
                [key]: e.target.value === "" ? "" : Number(e.target.value),
                geofenceId: null,
              })
            }
          />
        ))}
      </Stack>
      {!!addresses.length && (
        <Typography variant="caption">
          {addresses[0].provider} · © OpenStreetMap contributors
        </Typography>
      )}
    </Stack>
  );
}

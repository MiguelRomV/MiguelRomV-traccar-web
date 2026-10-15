import { useEffect, useState } from "react";
import { Autocomplete, Stack, TextField, Typography } from "@mui/material";
import { useAttributePreference } from "../../common/util/preferences";
import { searchRouteAddresses } from "../../common/util/georouteGeocoder";
export default function GeorouteAddress({ label, value, onChange }) {
  const key = useAttributePreference(
      "tomTomKey",
      import.meta.env.VITE_TOMTOM_API_KEY || "",
    ),
    [query, setQuery] = useState(value.label || ""),
    [options, setOptions] = useState([]),
    [error, setError] = useState("");
  useEffect(() => {
    if (query.trim().length < 3 || query === value.label) return;
    const abort = new AbortController(),
      timer = setTimeout(async () => {
        try {
          setOptions(await searchRouteAddresses(query, key, abort.signal));
          setError("");
        } catch (e) {
          if (e.name !== "AbortError")
            setError(
              "No se pudo buscar la dirección. Puedes usar coordenadas.",
            );
        }
      }, 800);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [query, key, value.label]);
  return (
    <Stack gap={1}>
      <Autocomplete
        options={options}
        filterOptions={(x) => x}
        getOptionLabel={(o) => (typeof o === "string" ? o : o.label)}
        inputValue={query}
        onInputChange={(_e, v, reason) => {
          setQuery(v);
          if (reason === "input") setOptions([]);
        }}
        onChange={(_e, v) => {
          if (v) {
            onChange(v);
            setQuery(v.label);
          }
        }}
        renderInput={(params) => (
          <TextField
            {...params}
            label={label}
            helperText={error || "Busca una dirección o introduce coordenadas."}
          />
        )}
      />
      <TextField
        label={`${label}: etiqueta`}
        value={value.label || ""}
        onChange={(e) => onChange({ ...value, label: e.target.value })}
      />
      <Stack direction="row" gap={1}>
        <TextField
          fullWidth
          label={`${label}: latitud`}
          type="number"
          value={value.lat ?? ""}
          onChange={(e) =>
            onChange({
              ...value,
              lat: e.target.value === "" ? "" : Number(e.target.value),
            })
          }
        />
        <TextField
          fullWidth
          label={`${label}: longitud`}
          type="number"
          value={value.lng ?? ""}
          onChange={(e) =>
            onChange({
              ...value,
              lng: e.target.value === "" ? "" : Number(e.target.value),
            })
          }
        />
      </Stack>
      {options.length > 0 && (
        <Typography variant="caption">
          Resultados: {options[0]?.provider} · © OpenStreetMap contributors
        </Typography>
      )}
    </Stack>
  );
}

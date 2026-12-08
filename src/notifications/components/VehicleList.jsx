import { useMemo, useState } from "react";
import {
  Box,
  Checkbox,
  Chip,
  List,
  ListItemButton,
  ListItemText,
  Pagination,
  Tab,
  Tabs,
  TextField,
} from "@mui/material";
import VehicleIcon3D from "../../common/components/VehicleIcon3D";

export default function VehicleList({
  devices,
  groups = {},
  activeId,
  selectedIds = [],
  multiple = false,
  onSelect,
  onToggle,
}) {
  const [search, setSearch] = useState(""),
    [tab, setTab] = useState(0),
    [page, setPage] = useState(1);
  const filtered = useMemo(
    () =>
      devices
        .filter(
          (d) =>
            (tab !== 2 || d.status === "online") &&
            (d.name + " " + (groups[d.groupId]?.name || ""))
              .toLowerCase()
              .includes(search.toLowerCase()),
        )
        .sort((a, b) =>
          tab === 1
            ? (groups[a.groupId]?.name || "").localeCompare(
                groups[b.groupId]?.name || "",
              )
            : a.name.localeCompare(b.name),
        ),
    [devices, groups, search, tab],
  );
  return (
    <Box>
      <TextField
        fullWidth
        label="Buscar vehículo o grupo…"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setPage(1);
        }}
      />
      <Tabs
        value={tab}
        onChange={(_e, v) => {
          setTab(v);
          setPage(1);
        }}
        variant="fullWidth"
      >
        <Tab label="Todos" />
        <Tab label="Grupos" />
        <Tab label="Activos" />
      </Tabs>
      <List>
        {filtered.slice((page - 1) * 30, page * 30).map((d) => (
          <ListItemButton
            key={d.id}
            selected={activeId === d.id}
            onClick={() => onSelect(d.id)}
          >
            {multiple && (
              <Checkbox
                checked={selectedIds.includes(d.id)}
                onClick={(e) => e.stopPropagation()}
                onChange={() => onToggle(d.id)}
                slotProps={{ input: { "aria-label": "Seleccionar " + d.name } }}
              />
            )}
            <VehicleIcon3D
              type={d.attributes?.vehicleType || d.category}
              color={d.attributes?.vehicleColor}
            />
            <ListItemText
              primary={d.name}
              secondary={groups[d.groupId]?.name}
            />
            <Chip
              size="small"
              color={d.status === "online" ? "success" : "default"}
              label={d.status === "online" ? "En línea" : "Fuera de línea"}
            />
          </ListItemButton>
        ))}
      </List>
      <Pagination
        count={Math.max(1, Math.ceil(filtered.length / 30))}
        page={page}
        onChange={(_e, v) => setPage(v)}
      />
    </Box>
  );
}

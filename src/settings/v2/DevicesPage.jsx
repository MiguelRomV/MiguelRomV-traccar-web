import Modal from "../../common/components/v2/Modal";
import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  Alert,
  Box,
  Button,
  IconButton,
  MenuItem,
  Stack,
  Slider,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import EditOutlined from "@mui/icons-material/EditOutlined";
import DeleteOutline from "@mui/icons-material/DeleteOutlineOutlined";
import Add from "@mui/icons-material/Add";
import LocalShippingOutlined from "@mui/icons-material/LocalShippingOutlined";
import TenantMoveModal from "../../super/TenantMoveModal";
import AuditHistoryLink from "../../super/AuditHistoryLink";
import AssignClientModal from "./AssignClientModal";
import { api } from "./api";
import DeviceCreateModal from "./DeviceCreateModal";
import { getUserRole } from "../../common/auth/roles";
import SectionLayout from "../../common/components/v2/SectionLayout";
import { colors, shadows } from "../../common/theme/v2/tokens";
import ManagementPanel, {
  ManagementHeader,
} from "../../common/components/v2/ManagementPanel";
import DataTable from "../../common/components/v2/DataTable";
import SettingsMenu from "../components/SettingsMenu";
import { useToast } from "../../common/components/v2/Toast";
import fetchOrThrow from "../../common/util/fetchOrThrow";
import { devicesActions } from "../../store";
import {
  normalizeVehicleColor,
  normalizeVehicleType,
  normalizeVehicleSize,
  vehicleSizes,
  vehicleColors,
  vehicleDataUrl,
  vehicleTypes,
} from "../../map/core/vehicleIcons";

export const vehicleLabels = {
  sedan: "Sedán",
  pickup: "Pickup",
  "moto-sport": "Moto deportiva",
  "moto-box": "Moto de reparto",
  "truck-box": "Camión de carga",
  "truck-dump": "Volteo",
  bus: "Autobús",
  "truck-trailer": "Tractocamión",
  crane: "Grúa",
  excavator: "Excavadora",
  bulldozer: "Bulldozer",
  grader: "Motoniveladora",
  "mining-truck": "Camión minero",
};
const colorNames = [
  "Azul",
  "Rojo",
  "Verde",
  "Naranja",
  "Gris",
  "Negro",
  "Blanco",
];
const appearance = (device) => ({
  type: normalizeVehicleType(device.attributes?.vehicleType || device.category),
  color: normalizeVehicleColor(device.attributes?.vehicleColor),
  size: normalizeVehicleSize(device.attributes?.vehicleSize),
});
const sizeNames = ["Muy pequeño", "Pequeño", "Normal", "Grande", "Muy grande"];
const sizeLabel = (size) =>
  `${sizeNames[vehicleSizes.indexOf(size)]} (${size === 1 ? "1.0" : size}×)`;

export default function DevicesPage() {
  const devices = useSelector((s) => s.devices.items),
    positions = useSelector((s) => s.session.positions),
    loaded = useSelector((s) => s.devices.loaded);
  const user = useSelector((s) => s.session.user);
  const canCreate = ["SUPER_ADMIN", "ADMIN", "MANAGER"].includes(
    getUserRole(user),
  );
  const [assigning, setAssigning] = useState(null),
    [globalDevices, setGlobalDevices] = useState([]),
    [globalLoading, setGlobalLoading] = useState(true),
    [listError, setListError] = useState(""),
    [version, setVersion] = useState(0),
    [metadata, setMetadata] = useState({}),
    [search, setSearch] = useState(""),
    [company, setCompany] = useState(""),
    [stateFilter, setStateFilter] = useState("");
  const superAdmin = getUserRole(user) === "SUPER_ADMIN";
  useEffect(() => {
    let active = true;
    if (canCreate)
      api(superAdmin ? "/api/super/devices" : "/api/admin/devices")
        .then((v) => {
          if (active) {
            setGlobalDevices(v.items);
            setGlobalLoading(false);
            setListError("");
            setMetadata(
              Object.fromEntries(v.items.map((d) => [d.id, d.metadata || {}])),
            );
          }
        })
        .catch((e) => {
          if (active) {
            setListError(e.message);
            setGlobalLoading(false);
          }
        });
    return () => {
      active = false;
    };
  }, [canCreate, version, superAdmin]);
  const availableDevices = superAdmin ? globalDevices : Object.values(devices);
  const rows = availableDevices.filter(
    (d) =>
      (d.name + " " + d.uniqueId)
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (!company ||
        String(d.attributes?.tenant_id || d.attributes?.tenantId || "") ===
          company) &&
      (!stateFilter || d.status === stateFilter),
  );
  const companies = availableDevices.reduce((all, d) => {
    const tid = d.attributes?.tenant_id || d.attributes?.tenantId;
    if (tid) all[tid] = metadata[d.id]?.tenant_name || "Empresa #" + tid;
    return all;
  }, {});
  const [creating, setCreating] = useState(false);
  const [moving, setMoving] = useState(null);
  const canDelete =
    user?.administrator === true ||
    user?.attributes?.is_super_admin === true ||
    user?.attributes?.tenant_role === "ADMIN";
  const dispatch = useDispatch(),
    toast = useToast();
  const [editing, setEditing] = useState(null),
    [type, setType] = useState("sedan"),
    [color, setColor] = useState(vehicleColors[0]),
    [size, setSize] = useState(1),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [editForm, setEditForm] = useState({
      name: "",
      uniqueId: "",
      model: "",
      phone: "",
      groupId: 0,
      assignedClientId: "",
      notes: "",
    }),
    [editOptions, setEditOptions] = useState({ users: [], groups: [] });
  const [deleting, setDeleting] = useState(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const remove = async () => {
    if (!canDelete || deleteConfirmation !== "ELIMINAR") return;
    setBusy(true);
    setError("");
    try {
      await fetchOrThrow(`/api/admin/devices/${deleting.id}`, {
        method: "DELETE",
      });
      dispatch(devicesActions.remove(deleting.id));
      dispatch(devicesActions.selectId(null));
      setVersion((v) => v + 1);
      setDeleting(null);
      toast("Vehículo eliminado");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const open = async (device) => {
    setEditing(device);
    setBusy(true);
    setError("");
    try {
      const [current, opts] = await Promise.all([
        api(`/api/admin/devices/${device.id}`),
        api("/api/admin/devices/options"),
      ]);
      const latest = current.device,
        value = appearance(latest),
        tid = current.tid;
      setType(value.type);
      setColor(value.color);
      setSize(value.size);
      setEditForm({
        name: latest.name,
        uniqueId: latest.uniqueId,
        model: latest.model || "",
        phone: latest.phone || "",
        groupId: latest.groupId || 0,
        assignedClientId: current.assignedClientId || "",
        notes: latest.attributes?.notes || "",
      });
      setEditOptions({
        users: opts.users.filter(
          (u) => u.tenant_id === tid && ["MANAGER", "VIEWER"].includes(u.role),
        ),
        groups: opts.groups.filter((g) => g.tenant_id === tid),
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await api(
        `/api/admin/devices/${editing.id}`,
        {
          ...editForm,
          assignedClientId: editForm.assignedClientId || null,
          groupId: Number(editForm.groupId),
          vehicleType: type,
          vehicleColor: color,
          vehicleSize: size,
        },
        "PATCH",
      );
      dispatch(devicesActions.update([result.device]));
      toast("Vehículo actualizado");
      setEditing(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const icon = (device, size = 40) => {
    const value = appearance(device);
    return (
      <Box
        component="img"
        alt={vehicleLabels[value.type]}
        src={vehicleDataUrl(value.type, value.color)}
        sx={{ width: size, height: size }}
      />
    );
  };
  const latestPosition = (device) => {
    const times = [
      positions[device.id]?.fixTime,
      metadata[device.id]?.last_position,
    ]
      .map((v) => (v ? Date.parse(v) : NaN))
      .filter(Number.isFinite);
    return times.length
      ? new Date(Math.max(...times)).toLocaleString("es-MX")
      : "Sin posición";
  };
  return (
    <SectionLayout title="Ajustes" menu={<SettingsMenu />}>
      <ManagementPanel>
        <ManagementHeader
          title={superAdmin ? "Dispositivos Globales" : "Dispositivos"}
          subtitle="Configura tipo, color y tamaño de cada vehículo"
          actions={
            canCreate && (
              <Button
                variant="contained"
                startIcon={<Add />}
                onClick={() => setCreating(true)}
              >
                Nuevo dispositivo
              </Button>
            )
          }
        />
        {listError && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {listError}
          </Alert>
        )}
        <Stack
          direction={{ xs: "column", md: "row" }}
          spacing={2}
          sx={{ mb: 2 }}
        >
          <TextField
            label="Buscar vehículo o IMEI"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {superAdmin && (
            <TextField
              select
              label="Empresa"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              sx={{ minWidth: 180 }}
            >
              <MenuItem value="">Todas</MenuItem>
              {Object.entries(companies).map(([key, value]) => (
                <MenuItem key={key} value={key}>
                  {value}
                </MenuItem>
              ))}
            </TextField>
          )}
          <TextField
            select
            label="Estado del vehículo"
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            sx={{ minWidth: 180 }}
          >
            <MenuItem value="">Todos</MenuItem>
            <MenuItem value="online">En línea</MenuItem>
            <MenuItem value="offline">Sin señal</MenuItem>
            <MenuItem value="unknown">Desconocido</MenuItem>
          </TextField>
        </Stack>
        <DataTable
          rows={rows}
          loading={superAdmin ? globalLoading : !loaded}
          onRowClick={canDelete ? open : undefined}
          rowSx={() => ({ cursor: "pointer" })}
          emptyTitle="Sin dispositivos"
          columns={[
            { key: "uniqueId", label: "IMEI" },
            ...(superAdmin
              ? [
                  {
                    key: "company",
                    label: "Empresa",
                    render: (d) => metadata[d.id]?.tenant_name || "Sin empresa",
                  },
                ]
              : []),
            {
              key: "assigned",
              label: "Cliente asignado",
              render: (d) =>
                metadata[d.id]?.assigned_clients ||
                metadata[d.id]?.owner_name ||
                "Sin cliente",
            },
            {
              key: "name",
              label: "Vehículo",
              sortable: true,
              render: (d) => (
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ alignItems: "center" }}
                >
                  {icon(d)}
                  <Typography>{d.name}</Typography>
                </Stack>
              ),
            },
            {
              key: "type",
              label: "Tipo",
              render: (d) => vehicleLabels[appearance(d).type],
            },
            {
              key: "color",
              label: "Color",
              render: (d) => (
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ alignItems: "center" }}
                >
                  <Box
                    sx={{
                      bgcolor: appearance(d).color,
                      width: 18,
                      height: 18,
                      borderRadius: "50%",
                      border: "1px solid",
                      borderColor: "divider",
                    }}
                  />{" "}
                  <Typography variant="caption">
                    {appearance(d).color}
                  </Typography>
                </Stack>
              ),
            },
            {
              key: "lastUpdate",
              label: "Última posición",
              render: latestPosition,
            },
            {
              key: "status",
              label: "Estado",
              render: (d) =>
                ({
                  online: "En línea",
                  offline: "Sin señal",
                  unknown: "Desconocido",
                })[d.status] || "Desconocido",
            },
            {
              key: "actions",
              label: "Acciones",
              render: (d) => (
                <Stack
                  direction="row"
                  alignItems="center"
                  sx={{ flexWrap: "wrap" }}
                >
                  {canDelete && (
                    <Button
                      onClick={(e) => {
                        e.stopPropagation();
                        setAssigning(d);
                      }}
                    >
                      Asignar cliente
                    </Button>
                  )}
                  {canDelete && <AuditHistoryLink type="device" id={d.id} />}
                  {getUserRole(user) === "SUPER_ADMIN" && (
                    <Tooltip title="Mover a otra empresa">
                      <Button
                        startIcon={<LocalShippingOutlined />}
                        aria-label={`Mover ${d.name}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          setMoving(d);
                        }}
                      >
                        Mover
                      </Button>
                    </Tooltip>
                  )}
                  {canDelete && (
                    <Button
                      startIcon={<EditOutlined />}
                      onClick={(e) => {
                        e.stopPropagation();
                        open(d);
                      }}
                    >
                      Editar vehículo
                    </Button>
                  )}
                  {canDelete && (
                    <Tooltip title="Eliminar vehículo">
                      <IconButton
                        color="error"
                        aria-label={`Eliminar ${d.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setError("");
                          setDeleteConfirmation("");
                          setDeleting(d);
                        }}
                      >
                        <DeleteOutline />
                      </IconButton>
                    </Tooltip>
                  )}
                </Stack>
              ),
            },
          ]}
        />
      </ManagementPanel>
      <AssignClientModal
        device={assigning}
        onClose={() => setAssigning(null)}
        onSaved={() => setVersion((v) => v + 1)}
      />
      <TenantMoveModal
        entity={moving}
        onClose={() => setMoving(null)}
        onMoved={() => setVersion((v) => v + 1)}
      />
      <DeviceCreateModal
        open={creating}
        onClose={() => setCreating(false)}
        labels={vehicleLabels}
        onCreated={async (device) => {
          if (canDelete) dispatch(devicesActions.update([device]));
          else {
            try {
              const response = await fetchOrThrow("/api/admin/devices");
              dispatch(devicesActions.update((await response.json()).items));
            } catch {
              toast(
                "Dispositivo creado. Actualiza la lista para verlo.",
                "warning",
              );
              return;
            }
          }
          setVersion((v) => v + 1);
          toast("Dispositivo creado");
        }}
      />
      <Modal
        open={Boolean(deleting)}
        onClose={busy ? undefined : () => setDeleting(null)}
        title="Eliminar vehículo"
        actions={
          <>
            <Button disabled={busy} onClick={() => setDeleting(null)}>
              Cancelar
            </Button>
            <Button
              color="error"
              variant="contained"
              disabled={busy || deleteConfirmation !== "ELIMINAR"}
              onClick={remove}
            >
              {busy ? "Eliminando…" : "Eliminar vehículo"}
            </Button>
          </>
        }
      >
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <Alert severity="warning">
            Se eliminará {deleting?.name}. Esta acción no se puede deshacer.
            {deleting?.attributes?.mobileDevice === true
              ? " El rastreo del celular se detendrá."
              : ""}
          </Alert>
          <TextField
            autoFocus
            label="Escribe ELIMINAR para confirmar"
            value={deleteConfirmation}
            onChange={(e) => setDeleteConfirmation(e.target.value)}
            autoComplete="off"
            disabled={busy}
          />
        </Stack>
      </Modal>
      <Modal
        open={Boolean(editing)}
        onClose={() => !busy && setEditing(null)}
        title={`Editar vehículo · ${editing?.name || ""}`}
        size="md"
        actions={
          <>
            <Button disabled={busy} onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button
              variant="contained"
              disabled={busy || !editForm.name.trim()}
              onClick={save}
            >
              {busy ? "Guardando…" : "Guardar"}
            </Button>
          </>
        }
      >
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        <Stack gap={2} sx={{ mt: 2 }}>
          <Typography variant="subtitle2">1 · Información básica</Typography>
          <TextField
            required
            label="Nombre del vehículo"
            value={editForm.name}
            disabled={busy}
            onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
          />
          <TextField
            label="IMEI / UniqueId"
            value={editForm.uniqueId}
            slotProps={{ input: { readOnly: true } }}
            helperText="Identificador registrado en Traccar; no se puede cambiar aquí."
          />
          <TextField
            label="Modelo del GPS"
            value={editForm.model}
            disabled={busy}
            onChange={(e) =>
              setEditForm({ ...editForm, model: e.target.value })
            }
          />
          <TextField
            label="Teléfono / chip del GPS"
            value={editForm.phone}
            disabled={busy}
            onChange={(e) =>
              setEditForm({ ...editForm, phone: e.target.value })
            }
          />
          <Typography variant="subtitle2">2 · Clasificación</Typography>
          <TextField
            select
            label="Tipo de vehículo"
            value={type}
            disabled={busy}
            onChange={(e) => setType(e.target.value)}
          >
            {vehicleTypes.map((t) => (
              <MenuItem key={t} value={t}>
                {vehicleLabels[t]}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            label="Grupo"
            value={editForm.groupId}
            disabled={busy}
            onChange={(e) =>
              setEditForm({ ...editForm, groupId: e.target.value })
            }
          >
            <MenuItem value={0}>Sin grupo</MenuItem>
            {editOptions.groups.map((g) => (
              <MenuItem key={g.id} value={g.id}>
                {g.name}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            label="Cliente asignado"
            value={editForm.assignedClientId}
            disabled={busy}
            onChange={(e) =>
              setEditForm({ ...editForm, assignedClientId: e.target.value })
            }
          >
            <MenuItem value="">Sin asignar</MenuItem>
            {editOptions.users.map((u) => (
              <MenuItem key={u.id} value={u.id}>
                {u.name}
              </MenuItem>
            ))}
          </TextField>
          <Typography variant="subtitle2">3 · Apariencia</Typography>
        </Stack>
        <Typography component="h3" variant="subtitle2" sx={{ mt: 2, mb: 1 }}>
          Color
        </Typography>
        <Stack
          role="radiogroup"
          aria-label="Color del vehículo"
          direction="row"
          spacing={1.5}
          sx={{ py: 1 }}
        >
          {vehicleColors.map((value, i) => (
            <Box
              component="button"
              key={value}
              role="radio"
              aria-checked={color === value}
              aria-label={colorNames[i]}
              disabled={busy}
              onClick={() => setColor(value)}
              sx={{
                width: 32,
                height: 32,
                bgcolor: value,
                borderRadius: "50%",
                cursor: "pointer",
                border: `2px solid ${colors.surface}`,
                boxShadow:
                  color === value ? shadows.colorSelected : shadows.colorOption,
              }}
            />
          ))}
        </Stack>
        <Typography component="h3" variant="subtitle2" sx={{ mt: 2 }}>
          Vista previa
        </Typography>
        <Box
          sx={{
            mt: 2,
            bgcolor: "background.default",
            borderRadius: 3,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-around",
            minHeight: 220,
          }}
        >
          <Box sx={{ textAlign: "center", width: "45%" }}>
            <Box
              component="img"
              alt="Tamaño normal"
              src={vehicleDataUrl(type, color)}
              sx={{ width: { xs: 84, sm: 120 }, height: { xs: 84, sm: 120 } }}
            />
            <Typography variant="caption" sx={{ display: "block" }}>
              Normal · 1.0×
            </Typography>
          </Box>
          <Box sx={{ textAlign: "center", width: "45%" }}>
            <Box
              component="img"
              alt={`Vista previa: ${vehicleLabels[type]}`}
              src={vehicleDataUrl(type, color)}
              sx={{
                width: { xs: 84 * size, sm: 120 * size },
                height: { xs: 84 * size, sm: 120 * size },
              }}
            />
            <Typography variant="caption" sx={{ display: "block" }}>
              {sizeLabel(size)}
            </Typography>
          </Box>
        </Box>
        <Typography
          id="vehicle-size-label"
          component="h3"
          variant="subtitle2"
          sx={{ mt: 2 }}
        >
          Tamaño del icono en el mapa
        </Typography>
        <Typography sx={{ mt: 1 }}>Tamaño: {sizeLabel(size)}</Typography>
        <Box sx={{ px: 3, pt: 1, pb: 2 }}>
          <Slider
            aria-labelledby="vehicle-size-label"
            aria-label="Tamaño del icono"
            disabled={busy}
            value={vehicleSizes.indexOf(size)}
            min={0}
            max={4}
            step={1}
            marks={vehicleSizes.map((value, index) => ({
              value: index,
              label: `${value}×`,
            }))}
            getAriaValueText={(value) => sizeLabel(vehicleSizes[value])}
            valueLabelDisplay="auto"
            valueLabelFormat={(value) => sizeLabel(vehicleSizes[value])}
            onChange={(_, value) => setSize(vehicleSizes[value])}
          />
        </Box>
        <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>
          4 · Notas
        </Typography>
        <TextField
          fullWidth
          multiline
          minRows={3}
          label="Notas"
          value={editForm.notes}
          disabled={busy}
          onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
          slotProps={{ htmlInput: { maxLength: 500 } }}
          helperText={`${editForm.notes.length}/500`}
        />
      </Modal>
    </SectionLayout>
  );
}

import DataTable from "../common/components/v2/DataTable";
import PageHeader from "../common/components/v2/PageHeader";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { IconButton } from "@mui/material";
import LocationSearchingIcon from "@mui/icons-material/LocationSearching";
import { useSelector } from "react-redux";
import { useTheme } from "@mui/material/styles";
import { formatAddress, formatTime } from "../common/util/formatter";
import ReportFilter, { updateReportParams } from "./components/ReportFilter";
import { prefixString, unprefixString } from "../common/util/stringUtils";
import {
  useTranslation,
  useTranslationKeys,
} from "../common/components/LocalizationProvider";
import SectionLayout from "../common/components/v2/SectionLayout";
import Button from "@mui/material/Button";
import ReportsMenu from "./components/ReportsMenu";
import usePersistedState from "../common/util/usePersistedState";
import ColumnSelect from "./components/ColumnSelect";
import ResizeHandle from "./components/ResizeHandle";
import { useCatch, useCatchCallback, useAsyncTask } from "../reactHelper";
import useReportStyles from "./common/useReportStyles";
import {
  useAttributePreference,
  usePreference,
} from "../common/util/preferences";
import MapView from "../map/core/MapView";
import MapGeofence from "../map/MapGeofence";
import MapMarkers from "../map/MapMarkers";
import MapCamera from "../map/MapCamera";
import scheduleReport from "./common/scheduleReport";
import MapScale from "../map/MapScale";
import SelectField from "../common/components/SelectField";
import fetchOrThrow from "../common/util/fetchOrThrow";
import exportExcel from "../common/util/exportExcel";
import exportPDF from "../common/util/exportPDF";
import AddressValue from "../common/components/AddressValue";
import formatEventData from "./common/formatEventData";
import { eventIconKey } from "../map/core/preloadImages";
import { deviceEquality } from "../common/util/deviceEquality";

const columnsArray = [
  ["eventTime", "positionFixTime"],
  ["type", "sharedType"],
  ["geofenceId", "sharedGeofence"],
  ["maintenanceId", "sharedMaintenance"],
  ["address", "positionAddress"],
  ["attributes", "commandData"],
];
const columnsMap = new Map(columnsArray);

const EventReportPage = () => {
  const navigate = useNavigate();
  const { classes } = useReportStyles();
  const t = useTranslation();
  const theme = useTheme();

  const [searchParams, setSearchParams] = useSearchParams();

  const devices = useSelector(
    (state) => state.devices.items,
    deviceEquality(["id", "name", "uniqueId"]),
  );
  const geofences = useSelector((state) => state.geofences.items);
  const maintenances = useSelector((state) => state.maintenances.items);

  const speedUnit = useAttributePreference("speedUnit");
  const coordinateFormat = usePreference("coordinateFormat");

  const [allEventTypes, setAllEventTypes] = useState([
    { id: "allEvents", label: "eventAll" },
  ]);

  const alarms = useTranslationKeys((it) => it.startsWith("alarm")).map(
    (it) => ({
      key: unprefixString("alarm", it),
      name: t(it),
    }),
  );

  const [columns, setColumns] = usePersistedState("eventColumns", [
    "eventTime",
    "type",
    "address",
    "attributes",
  ]);
  const eventTypes = useMemo(
    () => searchParams.getAll("eventType"),
    [searchParams],
  );
  const alarmTypes = useMemo(
    () => searchParams.getAll("alarmType"),
    [searchParams],
  );
  const [items, setItems] = useState([]);
  const [positions, setPositions] = useState({});
  const [loading, setLoading] = useState(false);
  const [tablePage, setTablePage] = useState(0);
  const [selectedItem, setSelectedItem] = useState(null);
  const [position, setPosition] = useState(null);

  useEffect(() => {
    if (!eventTypes.length) {
      updateReportParams(searchParams, setSearchParams, "eventType", [
        "allEvents",
      ]);
    }
  }, [searchParams, setSearchParams, eventTypes]);

  useEffect(() => {
    if (selectedItem?.positionId) {
      setPosition(positions[selectedItem.positionId] || null);
    } else {
      setPosition(null);
    }
  }, [selectedItem, positions]);

  useAsyncTask(async ({ signal }) => {
    const response = await fetchOrThrow("/api/notifications/types", { signal });
    const types = await response.json();
    setAllEventTypes((previous) => [
      ...previous,
      ...types.map((it) => ({
        id: it.type,
        label: prefixString("event", it.type),
      })),
    ]);
  }, []);

  const onShow = useCatchCallback(
    async ({ deviceIds, groupIds, from, to }) => {
      const query = new URLSearchParams({ from, to });
      deviceIds.forEach((deviceId) => query.append("deviceId", deviceId));
      groupIds.forEach((groupId) => query.append("groupId", groupId));
      eventTypes.forEach((it) => query.append("type", it));
      if (eventTypes[0] !== "allEvents" && eventTypes.includes("alarm")) {
        alarmTypes.forEach((it) => query.append("alarm", it));
      }
      setSelectedItem(null);
      setPosition(null);
      setLoading(true);
      try {
        const response = await fetchOrThrow(
          `/api/reports/events?${query.toString()}`,
          {
            headers: { Accept: "application/json" },
          },
        );
        const events = await response.json();
        setItems(events);
        const positionIds = Array.from(
          new Set(events.map((event) => event.positionId).filter((id) => id)),
        );
        const positionsMap = {};
        if (positionIds.length > 0) {
          const positionsQuery = new URLSearchParams();
          positionIds
            .slice(0, 128)
            .forEach((id) => positionsQuery.append("id", id));
          const positionsResponse = await fetchOrThrow(
            `/api/positions?${positionsQuery.toString()}`,
          );
          const positionsArray = await positionsResponse.json();
          positionsArray.forEach((p) => (positionsMap[p.id] = p));
        }
        setPositions(positionsMap);
      } finally {
        setLoading(false);
      }
    },
    [eventTypes, alarmTypes],
  );

  const onExport = useCatch(async ({ format }) => {
    const sheets = new Map();
    items.forEach((item) => {
      const deviceName = devices[item.deviceId].name;
      if (!sheets.has(deviceName)) {
        sheets.set(deviceName, []);
      }
      const row = {};
      columns.forEach((key) => {
        const header = t(columnsMap.get(key));
        if (key === "attributes" && item.type === "media") {
          row[header] = item.attributes.file;
        } else if (key === "address") {
          const position = positions[item.positionId];
          row[header] = position
            ? formatAddress(position, coordinateFormat)
            : "";
        } else {
          row[header] = formatValue(item, key);
        }
      });
      sheets.get(deviceName).push(row);
    });
    if (format === "pdf") {
      await exportPDF(t("reportEvents"), "events.pdf", sheets);
    } else {
      await exportExcel(t("reportEvents"), "events.xlsx", sheets, theme);
    }
  });

  const onSchedule = useCatch(async (deviceIds, groupIds, report) => {
    report.type = "events";
    if (eventTypes[0] !== "allEvents") {
      report.attributes.types = eventTypes.join(",");
    }
    await scheduleReport(deviceIds, groupIds, report);
    navigate("/reports/scheduled");
  });

  const formatValue = (item, key) => {
    const value = item[key];
    switch (key) {
      case "deviceId":
        return devices[value]?.name || value;
      case "eventTime":
        return formatTime(value, "seconds");
      case "type":
        return t(prefixString("event", value));
      case "geofenceId":
        if (value > 0) {
          const geofence = geofences[value];
          return geofence && geofence.name;
        }
        return null;
      case "maintenanceId":
        if (value > 0) {
          const maintenance = maintenances[value];
          return maintenance && maintenance.name;
        }
        return null;
      case "address": {
        const position = positions[item.positionId];
        if (position) {
          return (
            <AddressValue
              latitude={position.latitude}
              longitude={position.longitude}
              originalAddress={position.address}
            />
          );
        }
        return "";
      }
      case "attributes":
        return formatEventData(item, {
          deviceUniqueId: devices[item.deviceId]?.uniqueId,
          speedUnit,
          t,
        });
      default:
        return value;
    }
  };

  return (
    <SectionLayout title="Reportes" menu={<ReportsMenu />}>
      <div className={classes.container}>
        {selectedItem && (
          <>
            <div className={classes.containerMap}>
              <MapView>
                <MapGeofence />
                {position && selectedItem && (
                  <MapMarkers
                    markers={[
                      {
                        latitude: position.latitude,
                        longitude: position.longitude,
                        image: eventIconKey(selectedItem.type),
                        title: formatTime(position.fixTime, "seconds"),
                      },
                    ]}
                    showTitles
                  />
                )}
              </MapView>
              <MapScale />
              {position && (
                <MapCamera
                  latitude={position.latitude}
                  longitude={position.longitude}
                />
              )}
            </div>
            <ResizeHandle />
          </>
        )}
        <div className={classes.containerMain}>
          <PageHeader
            title="Eventos"
            subtitle="Consulta alertas y actividad de tus vehículos."
            actions={
              <Button
                variant="contained"
                type="submit"
                form="report-filter-event"
              >
                Consultar reporte
              </Button>
            }
          />
          <ReportFilter
            formId="report-filter-event"
            onShow={onShow}
            onExport={onExport}
            onSchedule={onSchedule}
            deviceType="multiple"
            loading={loading}
            formats={["xlsx", "pdf"]}
          >
            <div className={classes.filterItem}>
              <SelectField
                multiple
                singleLine
                data={allEventTypes}
                value={eventTypes}
                allValue="allEvents"
                titleGetter={(it) => t(it.label)}
                onChange={(e) =>
                  updateReportParams(
                    searchParams,
                    setSearchParams,
                    "eventType",
                    e.target.value,
                  )
                }
                label={t("reportEventTypes")}
                fullWidth
              />
            </div>
            {eventTypes[0] !== "allEvents" && eventTypes.includes("alarm") && (
              <div className={classes.filterItem}>
                <SelectField
                  multiple
                  singleLine
                  value={alarmTypes}
                  onChange={(e) =>
                    updateReportParams(
                      searchParams,
                      setSearchParams,
                      "alarmType",
                      e.target.value,
                    )
                  }
                  data={alarms}
                  keyGetter={(it) => it.key}
                  label={t("sharedAlarms")}
                  fullWidth
                />
              </div>
            )}
            <ColumnSelect
              columns={columns}
              setColumns={setColumns}
              columnsArray={columnsArray}
            />
          </ReportFilter>
          <DataTable
            columns={[
              {
                key: "actions",
                label: "Mapa",
                render: (item) => (
                  <IconButton
                    aria-label="Ver en mapa"
                    onClick={() =>
                      setSelectedItem(selectedItem === item ? null : item)
                    }
                  >
                    <LocationSearchingIcon fontSize="small" />
                  </IconButton>
                ),
              },
              {
                key: "device",
                label: t("sharedDevice"),
                render: (item) => devices[item.deviceId]?.name || item.deviceId,
              },
              ...columns.map((key) => ({
                key,
                label:
                  {
                    eventTime: "Hora ajustada",
                    address: "Dirección Calle",
                    attributes: "Datos",
                  }[key] || t(columnsMap.get(key)),
                sortable: false,
                render: (item) => formatValue(item, key),
              })),
            ]}
            rows={items
              .slice(tablePage * 20, tablePage * 20 + 20)
              .map((item, index) => ({
                ...item,
                __key: item.id || item.startPositionId || index,
              }))}
            rowKey="__key"
            loading={loading}
            total={items.length}
            page={Math.min(
              tablePage,
              Math.max(0, Math.ceil(items.length / 20) - 1),
            )}
            onPageChange={setTablePage}
            emptyTitle="Sin eventos en este período"
            emptySubtitle="Selecciona vehículos y ajusta las fechas para consultar tu flota."
          />
        </div>
      </div>
    </SectionLayout>
  );
};

export default EventReportPage;

import DataTable from "../common/components/v2/DataTable";
import PageHeader from "../common/components/v2/PageHeader";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { useTheme } from "@mui/material/styles";
import { IconButton } from "@mui/material";
import LocationSearchingIcon from "@mui/icons-material/LocationSearching";
import RouteIcon from "@mui/icons-material/Route";
import {
  formatAddress,
  formatDistance,
  formatSpeed,
  formatVolume,
  formatTime,
  formatNumericHours,
} from "../common/util/formatter";
import ReportFilter from "./components/ReportFilter";
import {
  useAttributePreference,
  usePreference,
} from "../common/util/preferences";
import { useTranslation } from "../common/components/LocalizationProvider";
import SectionLayout from "../common/components/v2/SectionLayout";
import Button from "@mui/material/Button";
import ReportsMenu from "./components/ReportsMenu";
import ColumnSelect from "./components/ColumnSelect";
import ResizeHandle from "./components/ResizeHandle";
import usePersistedState from "../common/util/usePersistedState";
import { useCatch, useCatchCallback, useAsyncTask } from "../reactHelper";
import useReportStyles from "./common/useReportStyles";
import MapView from "../map/core/MapView";
import MapRoutePath from "../map/MapRoutePath";
import AddressValue from "../common/components/AddressValue";
import MapMarkers from "../map/MapMarkers";
import MapCamera from "../map/MapCamera";
import MapGeofence from "../map/MapGeofence";
import scheduleReport from "./common/scheduleReport";
import MapScale from "../map/MapScale";
import fetchOrThrow from "../common/util/fetchOrThrow";
import exportExcel from "../common/util/exportExcel";
import exportPDF from "../common/util/exportPDF";
import { deviceEquality } from "../common/util/deviceEquality";

const columnsArray = [
  ["startTime", "reportStartTime"],
  ["startOdometer", "reportStartOdometer"],
  ["startAddress", "reportStartAddress"],
  ["endTime", "reportEndTime"],
  ["endOdometer", "reportEndOdometer"],
  ["endAddress", "reportEndAddress"],
  ["distance", "sharedDistance"],
  ["averageSpeed", "reportAverageSpeed"],
  ["maxSpeed", "reportMaximumSpeed"],
  ["duration", "reportDuration"],
  ["spentFuel", "reportSpentFuel"],
  ["driverName", "sharedDriver"],
];
const columnsMap = new Map(columnsArray);

const TripReportPage = () => {
  const navigate = useNavigate();
  const { classes } = useReportStyles();
  const t = useTranslation();
  const theme = useTheme();

  const devices = useSelector(
    (state) => state.devices.items,
    deviceEquality(["id", "name"]),
  );

  const distanceUnit = useAttributePreference("distanceUnit");
  const speedUnit = useAttributePreference("speedUnit");
  const volumeUnit = useAttributePreference("volumeUnit");
  const coordinateFormat = usePreference("coordinateFormat");

  const [columns, setColumns] = usePersistedState("tripColumns", [
    "startTime",
    "endTime",
    "distance",
    "averageSpeed",
  ]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [tablePage, setTablePage] = useState(0);
  const [selectedItem, setSelectedItem] = useState(null);
  const [route, setRoute] = useState(null);

  const markers = selectedItem && [
    {
      latitude: selectedItem.startLat,
      longitude: selectedItem.startLon,
      image: "start-success",
    },
    {
      latitude: selectedItem.endLat,
      longitude: selectedItem.endLon,
      image: "finish-error",
    },
  ];

  useAsyncTask(
    async ({ signal }) => {
      if (selectedItem) {
        const query = new URLSearchParams({
          deviceId: selectedItem.deviceId,
          from: selectedItem.startTime,
          to: selectedItem.endTime,
        });
        const response = await fetchOrThrow(
          `/api/reports/route?${query.toString()}`,
          {
            headers: { Accept: "application/json" },
            signal,
          },
        );
        setRoute(await response.json());
      } else {
        setRoute(null);
      }
    },
    [selectedItem],
  );

  const onShow = useCatchCallback(async ({ deviceIds, groupIds, from, to }) => {
    const query = new URLSearchParams({ from, to });
    deviceIds.forEach((deviceId) => query.append("deviceId", deviceId));
    groupIds.forEach((groupId) => query.append("groupId", groupId));
    setLoading(true);
    try {
      const response = await fetchOrThrow(
        `/api/reports/trips?${query.toString()}`,
        {
          headers: { Accept: "application/json" },
        },
      );
      setItems(await response.json());
    } finally {
      setLoading(false);
    }
  }, []);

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
        if (key === "startAddress") {
          row[header] = formatAddress(
            {
              address: item.startAddress,
              latitude: item.startLat,
              longitude: item.startLon,
            },
            coordinateFormat,
          );
        } else if (key === "endAddress") {
          row[header] = formatAddress(
            {
              address: item.endAddress,
              latitude: item.endLat,
              longitude: item.endLon,
            },
            coordinateFormat,
          );
        } else {
          row[header] = formatValue(item, key);
        }
      });
      sheets.get(deviceName).push(row);
    });
    if (format === "pdf") {
      await exportPDF(t("reportTrips"), "trips.pdf", sheets);
    } else {
      await exportExcel(t("reportTrips"), "trips.xlsx", sheets, theme);
    }
  });

  const onSchedule = useCatch(async (deviceIds, groupIds, report) => {
    report.type = "trips";
    await scheduleReport(deviceIds, groupIds, report);
    navigate("/reports/scheduled");
  });

  const navigateToReplay = (item) => {
    navigate({
      pathname: "/replay",
      search: new URLSearchParams({
        from: item.startTime,
        to: item.endTime,
        deviceId: item.deviceId,
      }).toString(),
    });
  };

  const formatValue = (item, key) => {
    const value = item[key];
    switch (key) {
      case "deviceId":
        return devices[value].name;
      case "startTime":
      case "endTime":
        return formatTime(value, "minutes");
      case "startOdometer":
      case "endOdometer":
      case "distance":
        return formatDistance(value, distanceUnit, t);
      case "averageSpeed":
      case "maxSpeed":
        return value > 0 ? formatSpeed(value, speedUnit, t) : null;
      case "duration":
        return formatNumericHours(value, t);
      case "spentFuel":
        return value > 0 ? formatVolume(value, volumeUnit, t) : null;
      case "startAddress":
        return (
          <AddressValue
            latitude={item.startLat}
            longitude={item.startLon}
            originalAddress={value}
          />
        );
      case "endAddress":
        return (
          <AddressValue
            latitude={item.endLat}
            longitude={item.endLon}
            originalAddress={value}
          />
        );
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
                {route && (
                  <>
                    <MapRoutePath positions={route} />
                    <MapMarkers markers={markers} />
                    <MapCamera positions={route} />
                  </>
                )}
              </MapView>
              <MapScale />
            </div>
            <ResizeHandle />
          </>
        )}
        <div className={classes.containerMain}>
          <PageHeader
            title="Viajes"
            subtitle="Analiza recorridos, distancias y tiempos de viaje."
            actions={
              <Button
                variant="contained"
                type="submit"
                form="report-filter-trip"
              >
                Consultar reporte
              </Button>
            }
          />
          <ReportFilter
            formId="report-filter-trip"
            onShow={onShow}
            onExport={onExport}
            onSchedule={onSchedule}
            deviceType="multiple"
            loading={loading}
            formats={["xlsx", "pdf"]}
          >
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
                label: "Mapa / ruta",
                render: (item) => (
                  <>
                    <IconButton
                      aria-label="Ver en mapa"
                      onClick={() =>
                        setSelectedItem(selectedItem === item ? null : item)
                      }
                    >
                      <LocationSearchingIcon fontSize="small" />
                    </IconButton>
                    <IconButton
                      aria-label="Repetir ruta"
                      onClick={() => navigateToReplay(item)}
                    >
                      <RouteIcon fontSize="small" />
                    </IconButton>
                  </>
                ),
              },
              {
                key: "device",
                label: t("sharedDevice"),
                render: (item) => devices[item.deviceId]?.name || item.deviceId,
              },
              ...columns.map((key) => ({
                key,
                label: t(columnsMap.get(key)),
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
            emptyTitle="Sin viajes en este período"
            emptySubtitle="Selecciona vehículos y ajusta las fechas para consultar tu flota."
          />
        </div>
      </div>
    </SectionLayout>
  );
};

export default TripReportPage;

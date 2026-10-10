import DataTable from "../common/components/v2/DataTable";
import PageHeader from "../common/components/v2/PageHeader";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { useTheme } from "@mui/material/styles";
import {} from "@mui/material";
import { formatNumericHours, formatTime } from "../common/util/formatter";
import ReportFilter, { updateReportParams } from "./components/ReportFilter";
import { useTranslation } from "../common/components/LocalizationProvider";
import SectionLayout from "../common/components/v2/SectionLayout";
import Button from "@mui/material/Button";
import ReportsMenu from "./components/ReportsMenu";
import ColumnSelect from "./components/ColumnSelect";
import usePersistedState from "../common/util/usePersistedState";
import { useCatch, useCatchCallback } from "../reactHelper";
import useReportStyles from "./common/useReportStyles";
import fetchOrThrow from "../common/util/fetchOrThrow";
import SelectField from "../common/components/SelectField";
import exportExcel from "../common/util/exportExcel";
import exportPDF from "../common/util/exportPDF";
import { deviceEquality } from "../common/util/deviceEquality";

const columnsArray = [
  ["geofenceId", "sharedGeofence"],
  ["startTime", "reportStartTime"],
  ["endTime", "reportEndTime"],
  ["duration", "reportDuration"],
];
const columnsMap = new Map(columnsArray);

const GeofenceReportPage = () => {
  const { classes } = useReportStyles();
  const t = useTranslation();
  const theme = useTheme();

  const [searchParams, setSearchParams] = useSearchParams();
  const geofenceIds = useMemo(
    () => searchParams.getAll("geofenceId").map(Number),
    [searchParams],
  );

  const devices = useSelector(
    (state) => state.devices.items,
    deviceEquality(["id", "name"]),
  );
  const geofences = useSelector((state) => state.geofences.items);

  const [columns, setColumns] = usePersistedState("geofenceColumns", [
    "geofenceId",
    "startTime",
    "endTime",
  ]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [tablePage, setTablePage] = useState(0);

  const onShow = useCatchCallback(
    async ({ deviceIds, groupIds, from, to }) => {
      const query = new URLSearchParams({ from, to });
      deviceIds.forEach((deviceId) => query.append("deviceId", deviceId));
      groupIds.forEach((groupId) => query.append("groupId", groupId));
      geofenceIds.forEach((geofenceId) =>
        query.append("geofenceId", geofenceId),
      );
      setLoading(true);
      try {
        const response = await fetchOrThrow(
          `/api/reports/geofences?${query.toString()}`,
          {
            headers: { Accept: "application/json" },
          },
        );
        setItems(await response.json());
      } finally {
        setLoading(false);
      }
    },
    [geofenceIds],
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
        row[header] = formatValue(item, key);
      });
      sheets.get(deviceName).push(row);
    });
    if (format === "pdf") {
      await exportPDF(t("sharedGeofences"), "geofences.pdf", sheets);
    } else {
      await exportExcel(t("sharedGeofences"), "geofences.xlsx", sheets, theme);
    }
  });

  const formatValue = (item, key) => {
    switch (key) {
      case "geofenceId":
        return geofences[item.geofenceId]?.name || item.geofenceId;
      case "startTime":
      case "endTime":
        return formatTime(item[key], "minutes");
      case "duration":
        return formatNumericHours(
          Date.parse(item.endTime) - Date.parse(item.startTime),
          t,
        );
      default:
        return item[key];
    }
  };

  return (
    <SectionLayout title="Reportes" menu={<ReportsMenu />}>
      <div className={classes.containerMain}>
        <PageHeader
          title="Geocercas"
          subtitle="Revisa entradas, salidas y permanencia en tus zonas."
          actions={
            <Button
              variant="contained"
              type="submit"
              form="report-filter-geofence"
            >
              Consultar reporte
            </Button>
          }
        />
        <ReportFilter
          formId="report-filter-geofence"
          onShow={onShow}
          onExport={onExport}
          deviceType="multiple"
          loading={loading}
          formats={["xlsx", "pdf"]}
        >
          <div className={classes.filterItem}>
            <SelectField
              label={t("sharedGeofences")}
              value={geofenceIds}
              onChange={(e) =>
                updateReportParams(
                  searchParams,
                  setSearchParams,
                  "geofenceId",
                  e.target.value,
                )
              }
              endpoint="/api/geofences"
              multiple
              singleLine
              fullWidth
            />
          </div>
          <ColumnSelect
            columns={columns}
            setColumns={setColumns}
            columnsArray={columnsArray}
          />
        </ReportFilter>
        <DataTable
          columns={[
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
          emptyTitle="Sin geocercas en este período"
          emptySubtitle="Selecciona vehículos y ajusta las fechas para consultar tu flota."
        />
      </div>
    </SectionLayout>
  );
};

export default GeofenceReportPage;

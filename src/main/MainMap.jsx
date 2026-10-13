import { lazy, Suspense, useCallback, useState } from "react";
import { useTheme } from "@mui/material/styles";
import useMediaQuery from "@mui/material/useMediaQuery";
import { useDispatch, useSelector } from "react-redux";
import MapView from "../map/core/MapView";
import MapSelectedDevice from "../map/main/MapSelectedDevice";
import MapAccuracy from "../map/main/MapAccuracy";
import MapGeofence from "../map/MapGeofence";
import MapCurrentLocation from "../map/MapCurrentLocation";
import PoiMap from "../map/main/PoiMap";
import MapPadding from "../map/MapPadding";
import { devicesActions } from "../store";
import MapDefaultCamera from "../map/main/MapDefaultCamera";
import MapLiveRoutes from "../map/main/MapLiveRoutes";
import MapPositionMarkers from "../map/MapPositionMarkers";
import MapOverlay from "../map/overlay/MapOverlay";
import MapGeocoder from "../map/control/MapGeocoder";
import MapScale from "../map/MapScale";
import MapRuler from "../map/control/MapRuler";
import MapNotification from "../map/control/MapNotification";
import MapActionToolbar from "../map/control/MapActionToolbar";
import useFeatures from "../common/util/useFeatures";
import useMapOverlays from "../map/overlay/useMapOverlays";
import GeofenceDrawer from "../map/control/GeofenceDrawer";

const StreetViewMini = lazy(() => import("../map/control/StreetViewMini"));

const MainMap = ({ filteredPositions, selectedPosition, onEventsClick }) => {
  const theme = useTheme();
  const dispatch = useDispatch();

  const desktop = useMediaQuery(theme.breakpoints.up("md"));

  const eventsAvailable = useSelector((state) => !!state.events.items.length);

  const features = useFeatures();

  const [rulerActive, setRulerActive] = useState(false);
  const [routesVisible, setRoutesVisible] = useState(true);
  const [labelsVisible, setLabelsVisible] = useState(true);
  const [geofenceActive, setGeofenceActive] = useState(false);
  const [trafficVisible, setTrafficVisible] = useState(false);
  const [trafficFailed, setTrafficFailed] = useState(false);
  const [streetViewOpen, setStreetViewOpen] = useState(
    () => window.localStorage.getItem("streetViewPanelOpen") === "true",
  );
  const toggleStreetView = () => {
    setStreetViewOpen((value) => {
      window.localStorage.setItem("streetViewPanelOpen", String(!value));
      return !value;
    });
  };
  const trafficAvailable =
    useMapOverlays().some(
      (overlay) => overlay.id === "tomTomFlow" && overlay.available,
    ) && !trafficFailed;
  const forcedOverlayIds = trafficVisible ? ["tomTomFlow"] : [];

  const onMarkerClick = useCallback(
    (_, deviceId) => {
      dispatch(devicesActions.selectId(deviceId));
    },
    [dispatch],
  );

  return (
    <>
      <MapView>
        <MapOverlay
          forcedIds={forcedOverlayIds}
          onOverlayAuthError={() => {
            setTrafficVisible(false);
            setTrafficFailed(true);
          }}
        />
        <MapGeofence />
        <GeofenceDrawer
          active={geofenceActive}
          onClose={() => setGeofenceActive(false)}
        />
        <MapAccuracy positions={filteredPositions} />
        <MapLiveRoutes
          deviceIds={filteredPositions.map((p) => p.deviceId)}
          visible={routesVisible}
        />
        <MapPositionMarkers
          positions={filteredPositions}
          onMarkerClick={onMarkerClick}
          selectedPosition={selectedPosition}
          showStatus
          titleField="speed"
          disabled={rulerActive}
          showTitles={labelsVisible}
        />
        <MapDefaultCamera filteredPositions={filteredPositions} />
        <MapSelectedDevice />
        <PoiMap />
        <MapRuler
          positions={filteredPositions}
          onActiveChange={setRulerActive}
        />
        {!features.disableEvents && (
          <MapNotification enabled={eventsAvailable} onClick={onEventsClick} />
        )}
      </MapView>
      <MapScale />
      <MapCurrentLocation />
      <MapGeocoder />
      {selectedPosition && streetViewOpen && (
        <Suspense fallback={null}>
          <StreetViewMini
            position={selectedPosition}
            onClose={toggleStreetView}
          />
        </Suspense>
      )}
      <MapActionToolbar
        routesVisible={routesVisible}
        setRoutesVisible={setRoutesVisible}
        labelsVisible={labelsVisible}
        setLabelsVisible={setLabelsVisible}
        geofenceActive={geofenceActive}
        setGeofenceActive={setGeofenceActive}
        trafficAvailable={trafficAvailable}
        trafficVisible={trafficVisible}
        setTrafficVisible={setTrafficVisible}
        streetViewOpen={streetViewOpen}
        streetViewAvailable={Boolean(selectedPosition)}
        toggleStreetView={toggleStreetView}
      />
      {desktop && (
        <MapPadding
          start={
            parseInt(theme.dimensions.drawerWidthDesktop, 10) +
            parseInt(theme.dimensions.sideNavWidth, 10) +
            parseInt(theme.spacing(1.5), 10)
          }
        />
      )}
    </>
  );
};

export default MainMap;

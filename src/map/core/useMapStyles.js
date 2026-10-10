import { useMemo } from "react";
import { useSelector } from "react-redux";
import { useTranslation } from "../../common/components/LocalizationProvider";
import { useAttributePreference } from "../../common/util/preferences";

import { buildMapStyles } from "./mapStyles";

export default () => {
  const t = useTranslation();

  const googleKey = useAttributePreference("googleKey");
  const mapTilerKey = useAttributePreference("mapTilerKey");
  const locationIqKey =
    useAttributePreference("locationIqKey") ||
    "pk.0f147952a41c555a5b70614039fd148b";
  const bingMapsKey = useAttributePreference("bingMapsKey");
  const tomTomKey = useAttributePreference("tomTomKey");
  const hereKey = useAttributePreference("hereKey");
  const mapboxAccessToken = useAttributePreference("mapboxAccessToken");
  const ordnanceSurveyKey =
    useAttributePreference("ordnanceSurveyKey") ||
    "EAZ8p83u72FTGiLjLC2MsTAl1ko6XQHC";
  const customMapUrl = useSelector((state) => state.session.server.mapUrl);

  return useMemo(
    () =>
      buildMapStyles({
        t,
        googleKey,
        mapTilerKey,
        locationIqKey,
        bingMapsKey,
        tomTomKey,
        hereKey,
        mapboxAccessToken,
        ordnanceSurveyKey,
        customMapUrl,
      }),
    [
      t,
      mapTilerKey,
      locationIqKey,
      bingMapsKey,
      tomTomKey,
      hereKey,
      mapboxAccessToken,
      ordnanceSurveyKey,
      customMapUrl,
      googleKey,
    ],
  );
};

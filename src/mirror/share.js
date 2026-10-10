export const mirrorShareEvent = "vigilateh:mirror-share";
export const openMirrorShare = (vehicleIds = []) =>
  window.dispatchEvent(
    new CustomEvent(mirrorShareEvent, { detail: vehicleIds }),
  );

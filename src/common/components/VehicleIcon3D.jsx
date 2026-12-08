import { vehicleDataUrl } from "../../map/core/vehicleIcons";

const VehicleIcon3D = ({ type, color = "#0A76C4", size = 40 }) => (
  <img
    src={vehicleDataUrl(type, color)}
    alt=""
    width={size}
    height={size}
    style={{ display: "block", objectFit: "contain", flexShrink: 0 }}
  />
);
export default VehicleIcon3D;

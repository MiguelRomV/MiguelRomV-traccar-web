import { useSelector } from "react-redux";
import { ADMIN, SUPER_ADMIN, MANAGER, getUserRole } from "../auth/roles";

export const useAdministrator = () =>
  useSelector((state) => {
    return [SUPER_ADMIN, ADMIN].includes(getUserRole(state.session.user));
  });

export const useManager = () =>
  useSelector((state) => {
    const admin = state.session.user.administrator;
    const manager = (state.session.user.userLimit || 0) !== 0;
    return admin || manager;
  });

export const useDeviceReadonly = () =>
  useSelector((state) => {
    if (getUserRole(state.session.user) === MANAGER) return true;
    const admin = state.session.user.administrator;
    const serverReadonly = state.session.server.readonly;
    const userReadonly = state.session.user.readonly;
    const serverDeviceReadonly = state.session.server.deviceReadonly;
    const userDeviceReadonly = state.session.user.deviceReadonly;
    return (
      !admin &&
      (serverReadonly ||
        userReadonly ||
        serverDeviceReadonly ||
        userDeviceReadonly)
    );
  });

export const useRestriction = (key) =>
  useSelector((state) => {
    const admin = state.session.user.administrator;
    const serverValue = state.session.server[key];
    const userValue = state.session.user[key];
    return !admin && (serverValue || userValue);
  });

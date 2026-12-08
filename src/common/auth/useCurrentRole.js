import { useSelector } from "react-redux";
import { ADMIN, SUPER_ADMIN, canRole, getUserRole } from "./roles";
const useCurrentRole = () => {
  const user = useSelector((state) => state.session.user);
  const role = getUserRole(user);
  return {
    role,
    isSuperAdmin: role === SUPER_ADMIN,
    isAdmin: role === SUPER_ADMIN || role === ADMIN,
    can: (action) => canRole(role, action),
  };
};
export default useCurrentRole;

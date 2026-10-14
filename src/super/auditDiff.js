const aliases = {
  uniqueid: "uniqueId",
  groupid: "groupId",
  lastupdate: "lastUpdate",
  positionid: "positionId",
  expirationtime: "expirationTime",
  userlimit: "userLimit",
  devicelimit: "deviceLimit",
  devicereadonly: "deviceReadonly",
  limitcommands: "limitCommands",
  disablereports: "disableReports",
};
function flatten(value, prefix = "", result = new Map()) {
  if (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length
  ) {
    for (const [key, child] of Object.entries(value))
      flatten(child, prefix ? prefix + "." + key : aliases[key] || key, result);
  } else if (prefix) result.set(prefix, value);
  return result;
}
export function auditDiff(before, after) {
  const old = flatten(before || {}),
    next = flatten(after?.changes || after?.request || after || {});
  return Array.from(new Set([...old.keys(), ...next.keys()])).map((field) => ({
    field,
    before: old.get(field) ?? null,
    after: next.get(field) ?? null,
    changed: JSON.stringify(old.get(field)) !== JSON.stringify(next.get(field)),
  }));
}

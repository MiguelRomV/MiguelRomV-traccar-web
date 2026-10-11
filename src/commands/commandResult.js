export const COMMAND_TIMEOUT = 90000;
export const COMMAND_SENT =
  "Comando enviado. Pendiente de confirmación del GPS.";

export function commandAcknowledgement(event, deviceId, sentAt) {
  if (
    event.type !== "commandResult" ||
    Number(event.deviceId) !== Number(deviceId) ||
    !(Date.parse(event.eventTime) >= sentAt)
  )
    return null;
  const result = String(event.attributes?.result ?? event.result ?? "").trim();
  if (!result) return null;
  if (
    /already|\bnot\b|fail|error|invalid|denied|unsupported|unsuccessful/i.test(
      result,
    )
  )
    return "failed";
  if (
    /^(ok|success|succeeded|executed)[.!\s]*$/i.test(result) ||
    /\b(successfully|successful|success|succeeded|executed)\b/i.test(result)
  )
    return "success";
  return null;
}

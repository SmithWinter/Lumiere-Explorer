export function parseTrustedProxyHops(value: string | undefined) {
  const normalized = value?.trim() ?? "";
  if (!/^\d+$/.test(normalized)) {
    return 0;
  }

  const hops = Number(normalized);
  return Number.isSafeInteger(hops) && hops >= 0 ? hops : 0;
}

export function assertProductionDevOtpDisabled(
  nodeEnvironment = process.env.NODE_ENV,
  exposeDevOtp = process.env.WIKIEXPLORER_EXPOSE_DEV_OTP,
) {
  if (nodeEnvironment?.trim().toLowerCase() === "production" && exposeDevOtp?.trim().toLowerCase() === "true") {
    throw new Error("WIKIEXPLORER_EXPOSE_DEV_OTP must be false or unset in production.");
  }
}

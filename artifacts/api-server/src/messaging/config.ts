export function messagingConfig(env: NodeJS.ProcessEnv = process.env) {
  const enabled = env.MESSAGING_ENABLED ?? "false";
  const rate = env.SMS_RATE_LIMIT_PER_HOUR ?? "500";
  if (
    !["false", "true"].includes(enabled) ||
    (env.MESSAGING_PROVIDER ?? "mock") !== "mock" ||
    (env.SMS_LIVE_SENDING_ENABLED ?? "false") !== "false" ||
    (env.MESSAGING_DEFAULT_REGION ?? "US") !== "US" ||
    !/^[1-9]\d*$/.test(rate) ||
    !Number.isSafeInteger(Number(rate))
  )
    throw new Error("Invalid messaging configuration");
  function optionalLimit(name: string) {
    const raw = env[name];
    if (raw === undefined) return undefined;
    if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw)))
      throw new Error(`Invalid ${name}`);
    return Number(raw);
  }
  return {
    enabled: enabled === "true",
    provider: "mock" as const,
    hourlyLimit: Number(rate),
    region: "US" as const,
    tenantHourlyLimit: optionalLimit("SMS_TENANT_RATE_LIMIT_PER_HOUR"),
    senderHourlyLimit: optionalLimit("SMS_SENDER_RATE_LIMIT_PER_HOUR"),
    providerAccountHourlyLimit: optionalLimit(
      "SMS_PROVIDER_ACCOUNT_RATE_LIMIT_PER_HOUR",
    ),
  };
}

// Shared by every future worker and campaign. An atomic reservation must satisfy all applicable limits.
export function rateBucket(
  scope: "global" | "tenant" | "sender" | "provider-account",
  id = "all",
) {
  return `dialog:messaging:v1:rate:${scope}:${encodeURIComponent(id)}`;
}

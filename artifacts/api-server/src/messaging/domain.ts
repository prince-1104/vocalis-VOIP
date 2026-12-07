import { parsePhoneNumberFromString } from "libphonenumber-js/max";

export function usPhone(input: string) {
  const phone = parsePhoneNumberFromString(input, {
    defaultCountry: "US",
    extract: false,
  });
  if (phone?.country !== "US" || phone.ext || !phone.isValid())
    throw new Error("Invalid US phone");
  return phone.number;
}

const campaign = {
  draft: ["scheduled", "cancelled"],
  scheduled: ["running", "paused", "cancelled", "failed"],
  running: [
    "paused",
    "completed",
    "partially_completed",
    "cancelled",
    "failed",
  ],
  paused: ["scheduled", "cancelled"],
  completed: [],
  partially_completed: [],
  cancelled: [],
  failed: [],
};
const message = {
  pending: ["queued", "opted_out", "cancelled"],
  queued: ["processing", "opted_out", "cancelled"],
  processing: [
    "accepted",
    "failed",
    "retry_scheduled",
    "requires_review",
    "opted_out",
  ],
  accepted: ["sent", "delivered", "undelivered", "failed", "requires_review"],
  sent: ["delivered", "undelivered", "failed", "requires_review"],
  retry_scheduled: ["queued", "cancelled", "opted_out"],
  requires_review: ["cancelled", "failed"],
  delivered: [],
  undelivered: [],
  failed: [],
  opted_out: [],
  cancelled: [],
};
export function assertTransition(
  kind: "campaign" | "message",
  from: string,
  to: string,
) {
  const graph: Record<string, readonly string[]> =
    kind === "campaign" ? campaign : message;
  if (!Object.hasOwn(graph, from) || !graph[from].includes(to))
    throw new Error("Invalid state transition");
}
export function eligible(
  consent: { optedOut: boolean; source: string; recordedAt: Date },
  approved: boolean,
  now = new Date(),
) {
  return (
    approved &&
    !consent.optedOut &&
    !!consent.source.trim() &&
    consent.recordedAt <= now
  );
}

import { createHash } from "node:crypto";

export type Delivery =
  | "accepted"
  | "sent"
  | "delivered"
  | "undelivered"
  | "failed"
  | "requires_review";
type Result =
  | { ok: true; sid: string; status: Delivery }
  | { ok: false; classification: "transient" | "permanent"; code: string };
export interface MessagingProvider {
  readonly capabilities: { channels: readonly string[]; live: boolean };
  send(input: {
    to: string;
    body: string;
    idempotencyKey: string;
  }): Promise<Result>;
  normalizeDelivery(raw: string): Delivery;
}

export class MockProvider implements MessagingProvider {
  readonly capabilities = { channels: ["sms"], live: false };
  constructor(
    private readonly scenario:
      | "success"
      | "transient"
      | "permanent" = "success",
  ) {}
  async send(input: {
    to: string;
    body: string;
    idempotencyKey: string;
  }): Promise<Result> {
    if (this.scenario !== "success")
      return {
        ok: false,
        classification: this.scenario,
        code: `mock_${this.scenario}`,
      };
    return {
      ok: true,
      sid:
        "mock_" +
        createHash("sha256").update(input.idempotencyKey).digest("hex"),
      status: "accepted",
    };
  }
  normalizeDelivery(raw: string): Delivery {
    switch (raw) {
      case "accepted":
      case "sent":
      case "delivered":
      case "undelivered":
      case "failed":
        return raw;
      default:
        return "requires_review";
    }
  }
}

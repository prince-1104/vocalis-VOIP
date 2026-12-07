import { sql } from "drizzle-orm";
import {
  pgTable,
  pgEnum,
  integer,
  text,
  serial,
  timestamp,
  boolean,
  unique,
  check,
  foreignKey,
  index,
} from "drizzle-orm/pg-core";
import { tenantsTable } from "./tenants";
import { contactsTable } from "./contacts";

export const campaignState = pgEnum("messaging_campaign_state", [
  "draft",
  "scheduled",
  "running",
  "paused",
  "completed",
  "partially_completed",
  "cancelled",
  "failed",
]);
export const messageState = pgEnum("messaging_message_state", [
  "pending",
  "queued",
  "processing",
  "accepted",
  "sent",
  "delivered",
  "undelivered",
  "failed",
  "retry_scheduled",
  "opted_out",
  "cancelled",
  "requires_review",
]);
const channel = pgEnum("messaging_channel", ["sms"]);
export { channel as messagingChannel };
const instant = (name: string) => timestamp(name, { withTimezone: true });
const shared = () => ({
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id")
    .notNull()
    .references(() => tenantsTable.id),
  channel: channel("channel").notNull().default("sms"),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const messagingAccounts = pgTable(
  "messaging_accounts",
  {
    ...shared(),
    provider: text("provider").notNull().default("mock"),
    sender: text("sender").notNull(),
    approved: boolean("approved").notNull().default(false),
  },
  (t) => [unique().on(t.tenantId, t.id)],
);

export const contactConsents = pgTable(
  "contact_consents",
  {
    ...shared(),
    ownerId: integer("owner_id").notNull(),
    contactId: integer("contact_id").notNull(),
    phone: text("phone").notNull(),
    source: text("source").notNull(),
    recordedAt: instant("recorded_at").notNull(),
    optedOut: boolean("opted_out").notNull().default(true),
  },
  (t) => [
    unique().on(t.tenantId, t.id),
    unique().on(t.tenantId, t.phone),
    unique().on(t.tenantId, t.id, t.phone),
    foreignKey({
      columns: [t.tenantId, t.ownerId],
      foreignColumns: [tenantsTable.id, tenantsTable.ownerId],
    }),
    foreignKey({
      columns: [t.contactId, t.ownerId],
      foreignColumns: [contactsTable.id, contactsTable.userId],
    }),
    check("consent_source_present", sql`length(trim(${t.source})) > 0`),
  ],
);

export const messageTemplates = pgTable(
  "message_templates",
  {
    ...shared(),
    body: text("body").notNull(),
  },
  (t) => [unique().on(t.tenantId, t.id)],
);

export const messagingCampaigns = pgTable(
  "messaging_campaigns",
  {
    ...shared(),
    accountId: integer("account_id").notNull(),
    templateId: integer("template_id").notNull(),
    name: text("name").notNull(),
    status: campaignState("status").notNull().default("draft"),
    scheduledAt: instant("scheduled_at"),
  },
  (t) => [
    unique().on(t.tenantId, t.id),
    foreignKey({
      columns: [t.tenantId, t.accountId],
      foreignColumns: [messagingAccounts.tenantId, messagingAccounts.id],
    }),
    foreignKey({
      columns: [t.tenantId, t.templateId],
      foreignColumns: [messageTemplates.tenantId, messageTemplates.id],
    }),
    index().on(t.tenantId, t.status, t.scheduledAt),
  ],
);

export const campaignRecipients = pgTable(
  "messaging_recipients",
  {
    ...shared(),
    campaignId: integer("campaign_id").notNull(),
    consentId: integer("consent_id").notNull(),
    phone: text("phone").notNull(),
    status: messageState("status").notNull().default("pending"),
    attemptCount: integer("attempt_count").notNull().default(0),
  },
  (t) => [
    unique().on(t.tenantId, t.id),
    foreignKey({
      columns: [t.tenantId, t.campaignId],
      foreignColumns: [messagingCampaigns.tenantId, messagingCampaigns.id],
    }),
    foreignKey({
      columns: [t.tenantId, t.consentId, t.phone],
      foreignColumns: [
        contactConsents.tenantId,
        contactConsents.id,
        contactConsents.phone,
      ],
    }),
    unique().on(t.tenantId, t.campaignId, t.phone),
  ],
);

export const messageAttempts = pgTable(
  "message_attempts",
  {
    ...shared(),
    recipientId: integer("recipient_id").notNull(),
    provider: text("provider").notNull(),
    providerSid: text("provider_sid"),
    deliveryStatus: text("delivery_status"),
    errorCode: text("error_code"),
    failureReason: text("failure_reason"),
    idempotencyKey: text("idempotency_key").notNull(),
  },
  (t) => [
    unique().on(t.tenantId, t.id),
    foreignKey({
      columns: [t.tenantId, t.recipientId],
      foreignColumns: [campaignRecipients.tenantId, campaignRecipients.id],
    }),
    unique().on(t.tenantId, t.provider, t.providerSid),
    unique().on(t.tenantId, t.idempotencyKey),
  ],
);

export const messageEvents = pgTable(
  "message_events",
  {
    ...shared(),
    attemptId: integer("attempt_id").notNull(),
    status: messageState("status").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
  },
  (t) => [
    unique().on(t.tenantId, t.id),
    foreignKey({
      columns: [t.tenantId, t.attemptId],
      foreignColumns: [messageAttempts.tenantId, messageAttempts.id],
    }),
    unique().on(t.tenantId, t.idempotencyKey),
  ],
);

export const messageOutbox = pgTable(
  "message_outbox",
  {
    ...shared(),
    recipientId: integer("recipient_id").notNull(),
    availableAt: instant("available_at").notNull().defaultNow(),
    processedAt: instant("processed_at"),
    idempotencyKey: text("idempotency_key").notNull(),
  },
  (t) => [
    unique().on(t.tenantId, t.id),
    foreignKey({
      columns: [t.tenantId, t.recipientId],
      foreignColumns: [campaignRecipients.tenantId, campaignRecipients.id],
    }),
    index().on(t.processedAt, t.availableAt),
    unique().on(t.tenantId, t.idempotencyKey),
  ],
);

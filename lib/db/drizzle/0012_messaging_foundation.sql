CREATE UNIQUE INDEX IF NOT EXISTS "tenants_id_owner_unique" ON "tenants" USING btree ("id","owner_id");--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'public.contacts'::regclass AND conname = 'contacts_id_user_id_unique'::name) THEN ALTER TABLE "contacts" ADD CONSTRAINT "contacts_id_user_id_unique" UNIQUE("id","user_id"); END IF; END $$;--> statement-breakpoint
DO $$ BEGIN CREATE TYPE "public"."messaging_campaign_state" AS ENUM('draft', 'scheduled', 'running', 'paused', 'completed', 'partially_completed', 'cancelled', 'failed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN CREATE TYPE "public"."messaging_message_state" AS ENUM('pending', 'queued', 'processing', 'accepted', 'sent', 'delivered', 'undelivered', 'failed', 'retry_scheduled', 'opted_out', 'cancelled', 'requires_review'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN CREATE TYPE "public"."messaging_channel" AS ENUM('sms'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "messaging_recipients" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"channel" "messaging_channel" DEFAULT 'sms' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"campaign_id" integer NOT NULL,
	"consent_id" integer NOT NULL,
	"phone" text NOT NULL,
	"status" "messaging_message_state" DEFAULT 'pending' NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "messaging_recipients_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "messaging_recipients_tenant_id_campaign_id_phone_unique" UNIQUE("tenant_id","campaign_id","phone")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "contact_consents" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"channel" "messaging_channel" DEFAULT 'sms' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"owner_id" integer NOT NULL,
	"contact_id" integer NOT NULL,
	"phone" text NOT NULL,
	"source" text NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	"opted_out" boolean DEFAULT true NOT NULL,
	CONSTRAINT "contact_consents_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "contact_consents_tenant_id_phone_unique" UNIQUE("tenant_id","phone"),
	CONSTRAINT "contact_consents_tenant_id_id_phone_unique" UNIQUE("tenant_id","id","phone"),
	CONSTRAINT "consent_source_present" CHECK (length(trim("contact_consents"."source")) > 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "message_attempts" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"channel" "messaging_channel" DEFAULT 'sms' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"recipient_id" integer NOT NULL,
	"provider" text NOT NULL,
	"provider_sid" text,
	"delivery_status" text,
	"error_code" text,
	"failure_reason" text,
	"idempotency_key" text NOT NULL,
	CONSTRAINT "message_attempts_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "message_attempts_tenant_id_provider_provider_sid_unique" UNIQUE("tenant_id","provider","provider_sid"),
	CONSTRAINT "message_attempts_tenant_id_idempotency_key_unique" UNIQUE("tenant_id","idempotency_key")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "message_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"channel" "messaging_channel" DEFAULT 'sms' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempt_id" integer NOT NULL,
	"status" "messaging_message_state" NOT NULL,
	"idempotency_key" text NOT NULL,
	CONSTRAINT "message_events_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "message_events_tenant_id_idempotency_key_unique" UNIQUE("tenant_id","idempotency_key")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "message_outbox" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"channel" "messaging_channel" DEFAULT 'sms' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"recipient_id" integer NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"idempotency_key" text NOT NULL,
	CONSTRAINT "message_outbox_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "message_outbox_tenant_id_idempotency_key_unique" UNIQUE("tenant_id","idempotency_key")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "message_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"channel" "messaging_channel" DEFAULT 'sms' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"body" text NOT NULL,
	CONSTRAINT "message_templates_tenant_id_id_unique" UNIQUE("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "messaging_accounts" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"channel" "messaging_channel" DEFAULT 'sms' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"provider" text DEFAULT 'mock' NOT NULL,
	"sender" text NOT NULL,
	"approved" boolean DEFAULT false NOT NULL,
	CONSTRAINT "messaging_accounts_tenant_id_id_unique" UNIQUE("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "messaging_campaigns" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"channel" "messaging_channel" DEFAULT 'sms' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"account_id" integer NOT NULL,
	"template_id" integer NOT NULL,
	"name" text NOT NULL,
	"status" "messaging_campaign_state" DEFAULT 'draft' NOT NULL,
	"scheduled_at" timestamp with time zone,
	CONSTRAINT "messaging_campaigns_tenant_id_id_unique" UNIQUE("tenant_id","id")
);
--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'public.messaging_recipients'::regclass AND conname = 'messaging_recipients_tenant_id_tenants_id_fk'::name) THEN ALTER TABLE "messaging_recipients" ADD CONSTRAINT "messaging_recipients_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'public.messaging_recipients'::regclass AND conname = 'messaging_recipients_tenant_id_campaign_id_messaging_campaigns_tenant_id_id_fk'::name) THEN ALTER TABLE "messaging_recipients" ADD CONSTRAINT "messaging_recipients_tenant_id_campaign_id_messaging_campaigns_tenant_id_id_fk" FOREIGN KEY ("tenant_id","campaign_id") REFERENCES "public"."messaging_campaigns"("tenant_id","id") ON DELETE no action ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'public.messaging_recipients'::regclass AND conname = 'messaging_recipients_tenant_id_consent_id_phone_contact_consents_tenant_id_id_phone_fk'::name) THEN ALTER TABLE "messaging_recipients" ADD CONSTRAINT "messaging_recipients_tenant_id_consent_id_phone_contact_consents_tenant_id_id_phone_fk" FOREIGN KEY ("tenant_id","consent_id","phone") REFERENCES "public"."contact_consents"("tenant_id","id","phone") ON DELETE no action ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'public.contact_consents'::regclass AND conname = 'contact_consents_tenant_id_tenants_id_fk'::name) THEN ALTER TABLE "contact_consents" ADD CONSTRAINT "contact_consents_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'public.contact_consents'::regclass AND conname = 'contact_consents_tenant_id_owner_id_tenants_id_owner_id_fk'::name) THEN ALTER TABLE "contact_consents" ADD CONSTRAINT "contact_consents_tenant_id_owner_id_tenants_id_owner_id_fk" FOREIGN KEY ("tenant_id","owner_id") REFERENCES "public"."tenants"("id","owner_id") ON DELETE no action ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'public.contact_consents'::regclass AND conname = 'contact_consents_contact_id_owner_id_contacts_id_user_id_fk'::name) THEN ALTER TABLE "contact_consents" ADD CONSTRAINT "contact_consents_contact_id_owner_id_contacts_id_user_id_fk" FOREIGN KEY ("contact_id","owner_id") REFERENCES "public"."contacts"("id","user_id") ON DELETE no action ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'public.message_attempts'::regclass AND conname = 'message_attempts_tenant_id_tenants_id_fk'::name) THEN ALTER TABLE "message_attempts" ADD CONSTRAINT "message_attempts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'public.message_attempts'::regclass AND conname = 'message_attempts_tenant_id_recipient_id_messaging_recipients_tenant_id_id_fk'::name) THEN ALTER TABLE "message_attempts" ADD CONSTRAINT "message_attempts_tenant_id_recipient_id_messaging_recipients_tenant_id_id_fk" FOREIGN KEY ("tenant_id","recipient_id") REFERENCES "public"."messaging_recipients"("tenant_id","id") ON DELETE no action ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'public.message_events'::regclass AND conname = 'message_events_tenant_id_tenants_id_fk'::name) THEN ALTER TABLE "message_events" ADD CONSTRAINT "message_events_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'public.message_events'::regclass AND conname = 'message_events_tenant_id_attempt_id_message_attempts_tenant_id_id_fk'::name) THEN ALTER TABLE "message_events" ADD CONSTRAINT "message_events_tenant_id_attempt_id_message_attempts_tenant_id_id_fk" FOREIGN KEY ("tenant_id","attempt_id") REFERENCES "public"."message_attempts"("tenant_id","id") ON DELETE no action ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'public.message_outbox'::regclass AND conname = 'message_outbox_tenant_id_tenants_id_fk'::name) THEN ALTER TABLE "message_outbox" ADD CONSTRAINT "message_outbox_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'public.message_outbox'::regclass AND conname = 'message_outbox_tenant_id_recipient_id_messaging_recipients_tenant_id_id_fk'::name) THEN ALTER TABLE "message_outbox" ADD CONSTRAINT "message_outbox_tenant_id_recipient_id_messaging_recipients_tenant_id_id_fk" FOREIGN KEY ("tenant_id","recipient_id") REFERENCES "public"."messaging_recipients"("tenant_id","id") ON DELETE no action ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'public.message_templates'::regclass AND conname = 'message_templates_tenant_id_tenants_id_fk'::name) THEN ALTER TABLE "message_templates" ADD CONSTRAINT "message_templates_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'public.messaging_accounts'::regclass AND conname = 'messaging_accounts_tenant_id_tenants_id_fk'::name) THEN ALTER TABLE "messaging_accounts" ADD CONSTRAINT "messaging_accounts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'public.messaging_campaigns'::regclass AND conname = 'messaging_campaigns_tenant_id_tenants_id_fk'::name) THEN ALTER TABLE "messaging_campaigns" ADD CONSTRAINT "messaging_campaigns_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'public.messaging_campaigns'::regclass AND conname = 'messaging_campaigns_tenant_id_account_id_messaging_accounts_tenant_id_id_fk'::name) THEN ALTER TABLE "messaging_campaigns" ADD CONSTRAINT "messaging_campaigns_tenant_id_account_id_messaging_accounts_tenant_id_id_fk" FOREIGN KEY ("tenant_id","account_id") REFERENCES "public"."messaging_accounts"("tenant_id","id") ON DELETE no action ON UPDATE no action; END IF; END $$;--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'public.messaging_campaigns'::regclass AND conname = 'messaging_campaigns_tenant_id_template_id_message_templates_tenant_id_id_fk'::name) THEN ALTER TABLE "messaging_campaigns" ADD CONSTRAINT "messaging_campaigns_tenant_id_template_id_message_templates_tenant_id_id_fk" FOREIGN KEY ("tenant_id","template_id") REFERENCES "public"."message_templates"("tenant_id","id") ON DELETE no action ON UPDATE no action; END IF; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "message_outbox_processed_at_available_at_index" ON "message_outbox" USING btree ("processed_at","available_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "messaging_campaigns_tenant_id_status_scheduled_at_index" ON "messaging_campaigns" USING btree ("tenant_id","status","scheduled_at");--> statement-breakpoint
CREATE OR REPLACE FUNCTION messaging_campaigns_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'draft' THEN RETURN NEW; END IF;
  ELSIF NEW.status = OLD.status OR (CASE OLD.status
    WHEN 'draft' THEN NEW.status IN ('scheduled', 'cancelled')
    WHEN 'scheduled' THEN NEW.status IN ('running', 'paused', 'cancelled', 'failed')
    WHEN 'running' THEN NEW.status IN ('paused', 'completed', 'partially_completed', 'cancelled', 'failed')
    WHEN 'paused' THEN NEW.status IN ('scheduled', 'cancelled')
    ELSE false END) THEN RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Invalid messaging state transition' USING ERRCODE = '23514';
END $$;
--> statement-breakpoint
CREATE OR REPLACE TRIGGER messaging_campaigns_state_guard BEFORE INSERT OR UPDATE OF status ON messaging_campaigns FOR EACH ROW EXECUTE FUNCTION messaging_campaigns_guard();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION messaging_recipients_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IN ('pending', 'queued', 'processing') AND EXISTS (
    SELECT 1 FROM contact_consents c
    JOIN messaging_campaigns p ON p.id = NEW.campaign_id AND p.tenant_id = c.tenant_id
    JOIN messaging_accounts a ON a.id = p.account_id AND a.tenant_id = p.tenant_id
    WHERE c.tenant_id = NEW.tenant_id AND c.id = NEW.consent_id
      AND (c.opted_out OR c.recorded_at > now() OR NOT a.approved)
  ) THEN
    RAISE EXCEPTION 'Recipient is suppressed' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'pending' THEN RETURN NEW; END IF;
  ELSIF NEW.status = OLD.status OR (CASE OLD.status
    WHEN 'pending' THEN NEW.status IN ('queued', 'opted_out', 'cancelled')
    WHEN 'queued' THEN NEW.status IN ('processing', 'opted_out', 'cancelled')
    WHEN 'processing' THEN NEW.status IN ('accepted', 'failed', 'retry_scheduled', 'requires_review', 'opted_out')
    WHEN 'accepted' THEN NEW.status IN ('sent', 'delivered', 'undelivered', 'failed', 'requires_review')
    WHEN 'sent' THEN NEW.status IN ('delivered', 'undelivered', 'failed', 'requires_review')
    WHEN 'retry_scheduled' THEN NEW.status IN ('queued', 'cancelled', 'opted_out')
    WHEN 'requires_review' THEN NEW.status IN ('cancelled', 'failed')
    ELSE false END) THEN RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Invalid messaging state transition' USING ERRCODE = '23514';
END $$;
--> statement-breakpoint
CREATE OR REPLACE TRIGGER messaging_recipients_state_guard BEFORE INSERT OR UPDATE OF status ON messaging_recipients FOR EACH ROW EXECUTE FUNCTION messaging_recipients_guard();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION messaging_suppress_recipients() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.opted_out THEN
    UPDATE messaging_recipients SET status = 'opted_out', updated_at = now()
    WHERE tenant_id = NEW.tenant_id AND consent_id = NEW.id
      AND status IN ('pending', 'queued', 'retry_scheduled');
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE OR REPLACE TRIGGER messaging_consent_suppression AFTER UPDATE OF opted_out ON contact_consents
FOR EACH ROW EXECUTE FUNCTION messaging_suppress_recipients();

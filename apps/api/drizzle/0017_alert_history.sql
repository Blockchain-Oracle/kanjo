CREATE TABLE "alert_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"device" text NOT NULL,
	"state" text DEFAULT 'queued' NOT NULL,
	"ticket" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "one_notification" UNIQUE("event_id","device"),
	CONSTRAINT "delivery_state" CHECK ("alert_deliveries"."state" in ('queued', 'sending', 'accepted', 'delivered', 'unavailable', 'uncertain', 'failed', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "alerts" ADD COLUMN "intent" text;--> statement-breakpoint
ALTER TABLE "alerts" ADD COLUMN "rule" jsonb;--> statement-breakpoint
ALTER TABLE "alerts" ADD COLUMN "series" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "alerts" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "alerts" ADD COLUMN "last_error" text;--> statement-breakpoint
ALTER TABLE "alerts" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "alert_deliveries" ADD CONSTRAINT "alert_deliveries_event_id_alert_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."alert_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "push_due" ON "alert_deliveries" USING btree ("state","next_at");--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_intent" UNIQUE("owner_wallet","intent");
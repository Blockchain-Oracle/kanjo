ALTER TABLE "alert_deliveries" ALTER COLUMN "event_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "alert_deliveries" ADD COLUMN "notice_key" text;--> statement-breakpoint
ALTER TABLE "alert_deliveries" ADD COLUMN "notice_wallet" text;--> statement-breakpoint
ALTER TABLE "alert_deliveries" ADD COLUMN "notice_cluster" "cluster";--> statement-breakpoint
ALTER TABLE "alert_deliveries" ADD COLUMN "receipt_id" text;--> statement-breakpoint
ALTER TABLE "push_tokens" ADD COLUMN "markets" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "push_tokens" ADD COLUMN "payment_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "push_tokens" ADD COLUMN "digest" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "push_tokens" ADD COLUMN "network" "cluster" DEFAULT 'mainnet' NOT NULL;--> statement-breakpoint
ALTER TABLE "push_tokens" ADD COLUMN "utc_offset" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "alert_deliveries" ADD CONSTRAINT "alert_deliveries_notice_wallet_wallets_address_fk" FOREIGN KEY ("notice_wallet") REFERENCES "public"."wallets"("address") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_deliveries" ADD CONSTRAINT "alert_deliveries_receipt_id_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_deliveries" ADD CONSTRAINT "one_wallet_notice" UNIQUE("device","notice_wallet","notice_key");--> statement-breakpoint
ALTER TABLE "alert_deliveries" ADD CONSTRAINT "exactly_one_notice" CHECK (("alert_deliveries"."event_id" is not null and "alert_deliveries"."notice_key" is null and "alert_deliveries"."receipt_id" is null and "alert_deliveries"."notice_wallet" is null and "alert_deliveries"."notice_cluster" is null) or ("alert_deliveries"."event_id" is null and "alert_deliveries"."notice_key" is not null and "alert_deliveries"."notice_wallet" is not null and "alert_deliveries"."notice_cluster" is not null));
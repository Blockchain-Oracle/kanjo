CREATE TYPE "public"."cluster" AS ENUM('mainnet', 'devnet');--> statement-breakpoint
CREATE TABLE "alert_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"alert_id" uuid NOT NULL,
	"crossing_key" text NOT NULL,
	"sample" jsonb NOT NULL,
	"fired_at" timestamp with time zone DEFAULT now() NOT NULL,
	"pushed_at" timestamp with time zone,
	CONSTRAINT "alert_events_alert_crossing" UNIQUE("alert_id","crossing_key")
);
--> statement-breakpoint
CREATE TABLE "alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_wallet" text NOT NULL,
	"cluster" "cluster",
	"kind" text NOT NULL,
	"subject" text NOT NULL,
	"comparator" text NOT NULL,
	"threshold" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"side" text DEFAULT 'unknown' NOT NULL,
	"last_sample" jsonb,
	"last_evaluated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alerts_kind" CHECK ("alerts"."kind" in ('price', 'liquidity', 'top10', 'loan-health')),
	CONSTRAINT "alerts_comparator" CHECK ("alerts"."comparator" in ('above', 'below')),
	CONSTRAINT "alerts_side" CHECK ("alerts"."side" in ('above', 'below', 'unknown'))
);
--> statement-breakpoint
CREATE TABLE "attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" text NOT NULL,
	"cluster" "cluster" NOT NULL,
	"payer" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"route" text NOT NULL,
	"pay_mint" text,
	"pay_max_base" numeric(20, 0),
	"expected_credit_base" numeric(20, 0) NOT NULL,
	"message" text,
	"message_hash" text,
	"signed_transaction" text,
	"blockhash" text,
	"last_valid_block_height" numeric(20, 0),
	"failure" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "attempts_id_cluster" UNIQUE("id","cluster"),
	CONSTRAINT "attempts_status" CHECK ("attempts"."status" in ('open', 'signed', 'submitted', 'confirmed', 'finalized', 'failed', 'expired')),
	CONSTRAINT "attempts_route" CHECK ("attempts"."route" in ('usdc', 'swap', 'card'))
);
--> statement-breakpoint
CREATE TABLE "baskets" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_wallet" text NOT NULL,
	"cluster" "cluster" DEFAULT 'mainnet' NOT NULL,
	"name" text NOT NULL,
	"items" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "call_counts" (
	"day" date NOT NULL,
	"provider" text NOT NULL,
	"endpoint" text NOT NULL,
	"calls" integer DEFAULT 0 NOT NULL,
	"credits" numeric(14, 1) DEFAULT 0 NOT NULL,
	CONSTRAINT "call_counts_day_provider_endpoint_pk" PRIMARY KEY("day","provider","endpoint")
);
--> statement-breakpoint
CREATE TABLE "card_orders" (
	"id" text PRIMARY KEY NOT NULL,
	"cluster" "cluster" NOT NULL,
	"wallet" text NOT NULL,
	"provider" text NOT NULL,
	"provider_order_id" text,
	"request_id" text,
	"status" text NOT NULL,
	"fiat_currency" text,
	"fiat_minor" bigint,
	"asset_mint" text,
	"asset_base" numeric(20, 0),
	"detail" jsonb,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_orders_provider_order" UNIQUE("provider","provider_order_id")
);
--> statement-breakpoint
CREATE TABLE "charges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cluster" "cluster" NOT NULL,
	"counter_id" text NOT NULL,
	"ticket_number" integer NOT NULL,
	"request_id" text NOT NULL,
	"hand_over" text DEFAULT 'waiting' NOT NULL,
	"handed_over_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "charges_request_id_unique" UNIQUE("request_id"),
	CONSTRAINT "charges_counter_ticket" UNIQUE("counter_id","ticket_number"),
	CONSTRAINT "charges_hand_over" CHECK ("charges"."hand_over" in ('waiting', 'handed-over'))
);
--> statement-breakpoint
CREATE TABLE "counters" (
	"id" text PRIMARY KEY NOT NULL,
	"cluster" "cluster" NOT NULL,
	"owner_wallet" text NOT NULL,
	"name" text NOT NULL,
	"recipient" text NOT NULL,
	"fiat_currency" text NOT NULL,
	"paused" boolean DEFAULT false NOT NULL,
	"next_ticket" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "counters_id_cluster" UNIQUE("id","cluster"),
	CONSTRAINT "counters_fiat_currency" CHECK ("counters"."fiat_currency" in ('USD', 'EUR', 'GBP', 'CAD', 'AUD', 'MYR', 'NGN', 'PHP'))
);
--> statement-breakpoint
CREATE TABLE "cover_counters" (
	"cluster" "cluster" NOT NULL,
	"day" date NOT NULL,
	"scope" text NOT NULL,
	"uses" integer DEFAULT 0 NOT NULL,
	"lamports" numeric(20, 0) DEFAULT 0 NOT NULL,
	CONSTRAINT "cover_counters_cluster_day_scope_pk" PRIMARY KEY("cluster","day","scope")
);
--> statement-breakpoint
CREATE TABLE "cover_uses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cluster" "cluster" NOT NULL,
	"wallet" text NOT NULL,
	"day" date NOT NULL,
	"attempt_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"lamports_reserved" numeric(20, 0) NOT NULL,
	"lamports_spent" numeric(20, 0),
	"status" text DEFAULT 'reserved' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cover_uses_attempt_id_unique" UNIQUE("attempt_id"),
	CONSTRAINT "cover_uses_status" CHECK ("cover_uses"."status" in ('reserved', 'spent', 'released')),
	CONSTRAINT "cover_uses_reason" CHECK ("cover_uses"."reason" in ('seeker', 'low-sol'))
);
--> statement-breakpoint
CREATE TABLE "duplicates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cluster" "cluster" NOT NULL,
	"request_id" text NOT NULL,
	"signature_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"credited_base" numeric(20, 0) NOT NULL,
	"status" text DEFAULT 'held' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "duplicates_signature_id_unique" UNIQUE("signature_id"),
	CONSTRAINT "duplicates_id_cluster" UNIQUE("id","cluster"),
	CONSTRAINT "duplicates_kind" CHECK ("duplicates"."kind" in ('paid-twice', 'short')),
	CONSTRAINT "duplicates_status" CHECK ("duplicates"."status" in ('held', 'refunded', 'kept'))
);
--> statement-breakpoint
CREATE TABLE "fulfillments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" text NOT NULL,
	"cluster" "cluster" NOT NULL,
	"signature_id" uuid NOT NULL,
	"credited_base" numeric(20, 0) NOT NULL,
	"finalized_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fulfillments_request_id_unique" UNIQUE("request_id"),
	CONSTRAINT "fulfillments_signature_id_unique" UNIQUE("signature_id"),
	CONSTRAINT "fulfillments_id_cluster" UNIQUE("id","cluster")
);
--> statement-breakpoint
CREATE TABLE "push_tokens" (
	"token" text PRIMARY KEY NOT NULL,
	"wallet" text NOT NULL,
	"platform" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_tokens_platform" CHECK ("push_tokens"."platform" in ('android', 'ios', 'web'))
);
--> statement-breakpoint
CREATE TABLE "receipts" (
	"id" text PRIMARY KEY NOT NULL,
	"cluster" "cluster" NOT NULL,
	"request_id" text NOT NULL,
	"fulfillment_id" uuid NOT NULL,
	"body" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "receipts_fulfillment_id_unique" UNIQUE("fulfillment_id")
);
--> statement-breakpoint
CREATE TABLE "refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cluster" "cluster" NOT NULL,
	"request_id" text NOT NULL,
	"duplicate_id" uuid,
	"original_signature" text NOT NULL,
	"refund_signature" text,
	"recipient" text NOT NULL,
	"amount_base" numeric(20, 0) NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refunds_cluster_refund_signature" UNIQUE("cluster","refund_signature"),
	CONSTRAINT "refunds_status" CHECK ("refunds"."status" in ('pending', 'sent', 'confirmed', 'failed')),
	CONSTRAINT "refunds_amount_positive" CHECK ("refunds"."amount_base" > 0)
);
--> statement-breakpoint
CREATE TABLE "requests" (
	"id" text PRIMARY KEY NOT NULL,
	"cluster" "cluster" NOT NULL,
	"kind" text DEFAULT 'request' NOT NULL,
	"owner_wallet" text NOT NULL,
	"recipient" text NOT NULL,
	"label" text,
	"fiat_currency" text NOT NULL,
	"fiat_minor" bigint NOT NULL,
	"rate" text NOT NULL,
	"rate_source" text NOT NULL,
	"rate_source_at" timestamp with time zone NOT NULL,
	"usdc_base" numeric(20, 0) NOT NULL,
	"rounding" text DEFAULT 'up-to-base-unit' NOT NULL,
	"reference" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"idempotency_key" text,
	"payload_hash" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "requests_reference_unique" UNIQUE("reference"),
	CONSTRAINT "requests_id_cluster" UNIQUE("id","cluster"),
	CONSTRAINT "requests_idempotency" UNIQUE("owner_wallet","cluster","idempotency_key"),
	CONSTRAINT "requests_status" CHECK ("requests"."status" in ('open', 'paying', 'checking', 'paid', 'underpaid', 'expired', 'cancelled')),
	CONSTRAINT "requests_kind" CHECK ("requests"."kind" in ('request', 'charge')),
	CONSTRAINT "requests_fiat_currency" CHECK ("requests"."fiat_currency" in ('USD', 'EUR', 'GBP', 'CAD', 'AUD', 'MYR', 'NGN', 'PHP')),
	CONSTRAINT "requests_amounts_positive" CHECK ("requests"."fiat_minor" > 0 and "requests"."usdc_base" > 0),
	CONSTRAINT "requests_idempotency_pair" CHECK (("requests"."idempotency_key" is null) = ("requests"."payload_hash" is null))
);
--> statement-breakpoint
CREATE TABLE "session_wallets" (
	"session_id" uuid NOT NULL,
	"wallet" text NOT NULL,
	"proved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_wallets_session_id_wallet_pk" PRIMARY KEY("session_id","wallet")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "sign_in_nonces" (
	"nonce" text PRIMARY KEY NOT NULL,
	"cluster" "cluster" NOT NULL,
	"input" jsonb NOT NULL,
	"session_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "signatures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cluster" "cluster" NOT NULL,
	"signature" text NOT NULL,
	"request_id" text NOT NULL,
	"attempt_id" uuid,
	"found_by" text NOT NULL,
	"commitment" text,
	"slot" bigint,
	"block_time" timestamp with time zone,
	"evidence" jsonb,
	"error" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "signatures_cluster_signature" UNIQUE("cluster","signature"),
	CONSTRAINT "signatures_id_cluster" UNIQUE("id","cluster"),
	CONSTRAINT "signatures_found_by" CHECK ("signatures"."found_by" in ('attempt', 'hint', 'reference')),
	CONSTRAINT "signatures_commitment" CHECK ("signatures"."commitment" is null or "signatures"."commitment" in ('processed', 'confirmed', 'finalized'))
);
--> statement-breakpoint
CREATE TABLE "wallets" (
	"address" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_sign_in_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "market_snapshots" ADD COLUMN "source_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "market_snapshots" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "alert_events" ADD CONSTRAINT "alert_events_alert_id_alerts_id_fk" FOREIGN KEY ("alert_id") REFERENCES "public"."alerts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_owner_wallet_wallets_address_fk" FOREIGN KEY ("owner_wallet") REFERENCES "public"."wallets"("address") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_request" FOREIGN KEY ("request_id","cluster") REFERENCES "public"."requests"("id","cluster") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "baskets" ADD CONSTRAINT "baskets_owner_wallet_wallets_address_fk" FOREIGN KEY ("owner_wallet") REFERENCES "public"."wallets"("address") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_orders" ADD CONSTRAINT "card_orders_request" FOREIGN KEY ("request_id","cluster") REFERENCES "public"."requests"("id","cluster") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charges" ADD CONSTRAINT "charges_counter" FOREIGN KEY ("counter_id","cluster") REFERENCES "public"."counters"("id","cluster") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charges" ADD CONSTRAINT "charges_request" FOREIGN KEY ("request_id","cluster") REFERENCES "public"."requests"("id","cluster") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "counters" ADD CONSTRAINT "counters_owner_wallet_wallets_address_fk" FOREIGN KEY ("owner_wallet") REFERENCES "public"."wallets"("address") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cover_uses" ADD CONSTRAINT "cover_uses_attempt" FOREIGN KEY ("attempt_id","cluster") REFERENCES "public"."attempts"("id","cluster") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "duplicates" ADD CONSTRAINT "duplicates_request" FOREIGN KEY ("request_id","cluster") REFERENCES "public"."requests"("id","cluster") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "duplicates" ADD CONSTRAINT "duplicates_signature" FOREIGN KEY ("signature_id","cluster") REFERENCES "public"."signatures"("id","cluster") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fulfillments" ADD CONSTRAINT "fulfillments_request" FOREIGN KEY ("request_id","cluster") REFERENCES "public"."requests"("id","cluster") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fulfillments" ADD CONSTRAINT "fulfillments_signature" FOREIGN KEY ("signature_id","cluster") REFERENCES "public"."signatures"("id","cluster") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_tokens" ADD CONSTRAINT "push_tokens_wallet_wallets_address_fk" FOREIGN KEY ("wallet") REFERENCES "public"."wallets"("address") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_request" FOREIGN KEY ("request_id","cluster") REFERENCES "public"."requests"("id","cluster") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_fulfillment" FOREIGN KEY ("fulfillment_id","cluster") REFERENCES "public"."fulfillments"("id","cluster") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_request" FOREIGN KEY ("request_id","cluster") REFERENCES "public"."requests"("id","cluster") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_duplicate" FOREIGN KEY ("duplicate_id","cluster") REFERENCES "public"."duplicates"("id","cluster") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_owner_wallet_wallets_address_fk" FOREIGN KEY ("owner_wallet") REFERENCES "public"."wallets"("address") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_wallets" ADD CONSTRAINT "session_wallets_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_wallets" ADD CONSTRAINT "session_wallets_wallet_wallets_address_fk" FOREIGN KEY ("wallet") REFERENCES "public"."wallets"("address") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sign_in_nonces" ADD CONSTRAINT "sign_in_nonces_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signatures" ADD CONSTRAINT "signatures_request" FOREIGN KEY ("request_id","cluster") REFERENCES "public"."requests"("id","cluster") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signatures" ADD CONSTRAINT "signatures_attempt" FOREIGN KEY ("attempt_id","cluster") REFERENCES "public"."attempts"("id","cluster") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "alerts_active_kind" ON "alerts" USING btree ("active","kind");--> statement-breakpoint
CREATE INDEX "alerts_owner" ON "alerts" USING btree ("owner_wallet");--> statement-breakpoint
CREATE UNIQUE INDEX "one_live_attempt" ON "attempts" USING btree ("request_id") WHERE "attempts"."status" in ('open', 'signed', 'submitted', 'confirmed');--> statement-breakpoint
CREATE INDEX "attempts_status_updated_at" ON "attempts" USING btree ("status","updated_at");--> statement-breakpoint
CREATE INDEX "baskets_owner" ON "baskets" USING btree ("owner_wallet");--> statement-breakpoint
CREATE INDEX "card_orders_wallet" ON "card_orders" USING btree ("wallet","created_at");--> statement-breakpoint
CREATE INDEX "counters_owner" ON "counters" USING btree ("owner_wallet");--> statement-breakpoint
CREATE INDEX "cover_uses_wallet_day" ON "cover_uses" USING btree ("cluster","wallet","day");--> statement-breakpoint
CREATE INDEX "push_tokens_wallet" ON "push_tokens" USING btree ("wallet");--> statement-breakpoint
CREATE INDEX "requests_owner" ON "requests" USING btree ("owner_wallet","cluster","created_at");--> statement-breakpoint
CREATE INDEX "requests_status_expires_at" ON "requests" USING btree ("status","expires_at");--> statement-breakpoint
CREATE INDEX "session_wallets_wallet" ON "session_wallets" USING btree ("wallet");--> statement-breakpoint
CREATE INDEX "sessions_expires_at" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "sign_in_nonces_expires_at" ON "sign_in_nonces" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "signatures_request" ON "signatures" USING btree ("request_id");
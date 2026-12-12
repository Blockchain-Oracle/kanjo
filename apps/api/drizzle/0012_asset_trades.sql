CREATE TABLE "trades" (
	"id" uuid PRIMARY KEY NOT NULL,
	"cluster" "cluster" NOT NULL,
	"wallet" text NOT NULL,
	"intent" text NOT NULL,
	"reference" text NOT NULL,
	"mint" text NOT NULL,
	"message" text NOT NULL,
	"message_hash" text NOT NULL,
	"last_valid_height" bigint NOT NULL,
	"status" text NOT NULL,
	"review" jsonb NOT NULL,
	"signature" text,
	"signed_transaction" text,
	"receipt" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trade_intent" UNIQUE("cluster","wallet","intent"),
	CONSTRAINT "trade_signature" UNIQUE("cluster","signature"),
	CONSTRAINT "trade_reference" UNIQUE("cluster","reference"),
	CONSTRAINT "trade_mainnet" CHECK ("trades"."cluster" = 'mainnet'),
	CONSTRAINT "trade_stage" CHECK ("trades"."status" in ('quoted', 'approving', 'sent', 'confirmed', 'expired', 'failed', 'checking')),
	CONSTRAINT "trade_receipt" CHECK (("trades"."status" = 'confirmed') = ("trades"."receipt" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "one_wallet_trade" ON "trades" USING btree ("cluster","wallet") WHERE "trades"."status" in ('approving','sent','checking');--> statement-breakpoint
CREATE INDEX "trade_wallet_history" ON "trades" USING btree ("cluster","wallet","created_at");
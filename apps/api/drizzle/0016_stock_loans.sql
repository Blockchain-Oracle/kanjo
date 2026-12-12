CREATE TABLE "loan_orders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"cluster" "cluster" NOT NULL,
	"wallet" text NOT NULL,
	"intent" text NOT NULL,
	"reference" text NOT NULL,
	"mint" text NOT NULL,
	"vault_id" integer NOT NULL,
	"position_id" integer NOT NULL,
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
	CONSTRAINT "loan_order_intent" UNIQUE("cluster","wallet","intent"),
	CONSTRAINT "loan_order_signature" UNIQUE("cluster","signature"),
	CONSTRAINT "loan_order_reference" UNIQUE("cluster","reference"),
	CONSTRAINT "loan_order_mainnet" CHECK ("loan_orders"."cluster" = 'mainnet'),
	CONSTRAINT "loan_order_stage" CHECK ("loan_orders"."status" in ('quoted', 'approving', 'sent', 'confirmed', 'expired', 'failed', 'checking')),
	CONSTRAINT "loan_order_receipt" CHECK (("loan_orders"."status" = 'confirmed') = ("loan_orders"."receipt" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "one_wallet_loan_order" ON "loan_orders" USING btree ("cluster","wallet") WHERE "loan_orders"."status" in ('approving','sent','checking');--> statement-breakpoint
CREATE INDEX "loan_order_wallet_history" ON "loan_orders" USING btree ("cluster","wallet","created_at");
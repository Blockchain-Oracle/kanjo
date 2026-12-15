CREATE TABLE "desk_gifts" (
	"wallet" text PRIMARY KEY NOT NULL,
	"signature" text,
	"items" jsonb NOT NULL,
	"request_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "desk_gifts_signature_unique" UNIQUE("signature")
);
--> statement-breakpoint
ALTER TABLE "trades" DROP CONSTRAINT "trade_mainnet";--> statement-breakpoint
ALTER TABLE "desk_gifts" ADD CONSTRAINT "desk_gifts_wallet_wallets_address_fk" FOREIGN KEY ("wallet") REFERENCES "public"."wallets"("address") ON DELETE no action ON UPDATE no action;
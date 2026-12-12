CREATE TABLE "basket_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cluster" "cluster" NOT NULL,
	"wallet" text NOT NULL,
	"basket_id" text NOT NULL,
	"intent" text NOT NULL,
	"action" text NOT NULL,
	"amount" text NOT NULL,
	"status" text NOT NULL,
	"groups" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "basket_order_intent" UNIQUE("cluster","wallet","intent"),
	CONSTRAINT "basket_order_mainnet" CHECK ("basket_orders"."cluster" = 'mainnet'),
	CONSTRAINT "basket_order_action" CHECK ("basket_orders"."action" in ('buy', 'sell', 'rebalance')),
	CONSTRAINT "basket_order_status" CHECK ("basket_orders"."status" in ('quoted', 'approving', 'sent', 'confirmed', 'expired', 'failed', 'checking', 'partial'))
);
--> statement-breakpoint
ALTER TABLE "basket_orders" ADD CONSTRAINT "basket_orders_wallet_wallets_address_fk" FOREIGN KEY ("wallet") REFERENCES "public"."wallets"("address") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "basket_orders" ADD CONSTRAINT "basket_orders_basket_id_baskets_id_fk" FOREIGN KEY ("basket_id") REFERENCES "public"."baskets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "one_wallet_basket_order" ON "basket_orders" USING btree ("cluster","wallet") WHERE "basket_orders"."status" in ('approving','sent','checking');--> statement-breakpoint
CREATE INDEX "basket_order_history" ON "basket_orders" USING btree ("cluster","wallet","basket_id","created_at");
ALTER TABLE "card_orders" ADD COLUMN "intent_key" text;--> statement-breakpoint
ALTER TABLE "card_orders" ADD COLUMN "delivery_signature" text;--> statement-breakpoint
ALTER TABLE "card_orders" ADD COLUMN "next_check_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "card_orders_check" ON "card_orders" USING btree ("next_check_at");--> statement-breakpoint
ALTER TABLE "card_orders" ADD CONSTRAINT "card_orders_intent" UNIQUE("cluster","wallet","intent_key");--> statement-breakpoint
ALTER TABLE "card_orders" ADD CONSTRAINT "card_orders_delivery" UNIQUE("cluster","delivery_signature");
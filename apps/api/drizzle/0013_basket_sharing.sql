ALTER TABLE "baskets" ADD COLUMN "share_id" text;--> statement-breakpoint
ALTER TABLE "baskets" ADD COLUMN "intent" text;--> statement-breakpoint
ALTER TABLE "baskets" ADD CONSTRAINT "baskets_share_id_unique" UNIQUE("share_id");--> statement-breakpoint
ALTER TABLE "baskets" ADD CONSTRAINT "basket_intent" UNIQUE("cluster","owner_wallet","intent");
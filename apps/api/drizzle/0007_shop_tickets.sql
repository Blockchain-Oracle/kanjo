ALTER TABLE "charges" ADD COLUMN "order_name" text;--> statement-breakpoint
ALTER TABLE "counters" ADD COLUMN "fixed_minor" bigint;--> statement-breakpoint
ALTER TABLE "counters" ADD COLUMN "creation_key" text;--> statement-breakpoint
ALTER TABLE "counters" ADD CONSTRAINT "counters_creation" UNIQUE("owner_wallet","cluster","creation_key");--> statement-breakpoint
ALTER TABLE "counters" ADD CONSTRAINT "positive_fixed_price" CHECK ("counters"."fixed_minor" is null or "counters"."fixed_minor">0);
ALTER TABLE "requests" DROP CONSTRAINT "requests_kind";--> statement-breakpoint
ALTER TABLE "requests" DROP CONSTRAINT "requests_amounts_positive";--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_send_direct" CHECK ("requests"."kind" <> 'send' or ("requests"."owner_wallet" <> "requests"."recipient" and "requests"."rounding" = 'exact-usdc'));--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_kind" CHECK ("requests"."kind" in ('request', 'charge', 'send'));--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_amounts_positive" CHECK (("requests"."fiat_minor" > 0 or ("requests"."kind" = 'send' and "requests"."fiat_minor" = 0)) and "requests"."usdc_base" > 0);
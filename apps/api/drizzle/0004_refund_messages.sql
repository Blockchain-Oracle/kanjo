ALTER TABLE "refunds" ADD COLUMN "idempotency_key" text;--> statement-breakpoint
ALTER TABLE "refunds" ADD COLUMN "reference" text;--> statement-breakpoint
ALTER TABLE "refunds" ADD COLUMN "message" text;--> statement-breakpoint
ALTER TABLE "refunds" ADD COLUMN "message_hash" text;--> statement-breakpoint
ALTER TABLE "refunds" ADD COLUMN "signed_transaction" text;--> statement-breakpoint
ALTER TABLE "refunds" ADD COLUMN "last_valid_block_height" numeric(20, 0);--> statement-breakpoint
ALTER TABLE "refunds" ADD COLUMN "fee_lamports" numeric(20, 0);--> statement-breakpoint
ALTER TABLE "refunds" ADD COLUMN "rent_lamports" numeric(20, 0);--> statement-breakpoint
ALTER TABLE "refunds" ADD COLUMN "private_note" text;--> statement-breakpoint
ALTER TABLE "refunds" ADD COLUMN "receipt" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "one_refund_per_credit" ON "refunds" USING btree ("duplicate_id") WHERE "refunds"."status" in ('pending', 'sent', 'confirmed');--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refund_key" UNIQUE("request_id","idempotency_key");
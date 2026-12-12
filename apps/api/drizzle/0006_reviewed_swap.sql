CREATE TABLE "payment_quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" text NOT NULL,
	"cluster" "cluster" NOT NULL,
	"review" jsonb NOT NULL,
	"message" text NOT NULL,
	"blockhash" text NOT NULL,
	"last_valid_block_height" numeric(20, 0) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attempts" ADD COLUMN "swap" jsonb;--> statement-breakpoint
ALTER TABLE "payment_quotes" ADD CONSTRAINT "payment_quote_request" FOREIGN KEY ("request_id","cluster") REFERENCES "public"."requests"("id","cluster") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_quote_expiry" ON "payment_quotes" USING btree ("expires_at");
CREATE TABLE "live_payments" (
	"instance" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"wallet" text NOT NULL,
	"cluster" "cluster" NOT NULL,
	"request_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"next_try" timestamp with time zone DEFAULT now() NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "live_payments_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "live_payments" ADD CONSTRAINT "live_payment_request" FOREIGN KEY ("request_id","cluster") REFERENCES "public"."requests"("id","cluster") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "live_payment_due" ON "live_payments" USING btree ("next_try");
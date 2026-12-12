ALTER TABLE "charges" ALTER COLUMN "counter_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "charges" ALTER COLUMN "ticket_number" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "charges" ADD CONSTRAINT "counter_ticket_pair" CHECK (("charges"."counter_id" IS NULL AND "charges"."ticket_number" IS NULL AND "charges"."order_name" IS NULL) OR ("charges"."counter_id" IS NOT NULL AND "charges"."ticket_number" IS NOT NULL AND "charges"."ticket_number">0));
--> statement-breakpoint
INSERT INTO "charges" ("cluster", "request_id", "created_at")
SELECT "cluster", "id", "created_at" FROM "requests" WHERE "kind" = 'charge'
ON CONFLICT ("request_id") DO NOTHING;

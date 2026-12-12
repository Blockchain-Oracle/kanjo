ALTER TABLE "duplicates" DROP CONSTRAINT "duplicates_kind";--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "review_cursor" text;--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "duplicates_request_status" ON "duplicates" USING btree ("request_id","status");--> statement-breakpoint
ALTER TABLE "duplicates" ADD CONSTRAINT "duplicates_kind" CHECK ("duplicates"."kind" in ('paid-twice', 'short', 'over', 'late', 'unmatched'));
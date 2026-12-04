CREATE TYPE "public"."return_event_type" AS ENUM('created', 'status_changed', 'details_updated', 'note_added', 'removed');--> statement-breakpoint
CREATE TYPE "public"."return_reason" AS ENUM('Damaged', 'Wrong Item', 'Size Issue', 'Not As Described', 'Changed Mind');--> statement-breakpoint
CREATE TYPE "public"."return_resolution" AS ENUM('Refund', 'Replacement', 'Store Credit');--> statement-breakpoint
CREATE TYPE "public"."return_status" AS ENUM('Open', 'In Review', 'Approved', 'Rejected', 'Completed');--> statement-breakpoint
CREATE SEQUENCE "public"."return_request_ref_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1001 CACHE 1;--> statement-breakpoint
CREATE TABLE "return_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"event_type" "return_event_type" NOT NULL,
	"from_status" "return_status",
	"to_status" "return_status",
	"actor_name" varchar(80) DEFAULT 'Support Agent' NOT NULL,
	"summary" text NOT NULL,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "return_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"author_name" varchar(80) DEFAULT 'Support Agent' NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "return_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" varchar(32) DEFAULT 'RET-' || nextval('return_request_ref_seq')::text NOT NULL,
	"customer_name" varchar(120) NOT NULL,
	"customer_email" varchar(160) NOT NULL,
	"customer_phone" varchar(40),
	"order_number" varchar(60) NOT NULL,
	"item_name" varchar(160) NOT NULL,
	"item_sku" varchar(60),
	"quantity" integer NOT NULL,
	"reason" "return_reason" NOT NULL,
	"issue_description" text,
	"status" "return_status" DEFAULT 'Open' NOT NULL,
	"resolution" "return_resolution",
	"refund_amount_cents" integer,
	"decided_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"removed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "return_requests_reference_unique" UNIQUE("reference"),
	CONSTRAINT "chk_quantity_positive" CHECK ("return_requests"."quantity" >= 1),
	CONSTRAINT "chk_approval_resolution_consistency" CHECK ((
        ("return_requests"."status" IN ('Open', 'In Review', 'Rejected') AND "return_requests"."resolution" IS NULL AND "return_requests"."refund_amount_cents" IS NULL)
        OR
        ("return_requests"."status" IN ('Approved', 'Completed') AND (
          ("return_requests"."resolution" = 'Refund' AND "return_requests"."refund_amount_cents" IS NOT NULL AND "return_requests"."refund_amount_cents" > 0)
          OR
          ("return_requests"."resolution" IN ('Replacement', 'Store Credit') AND "return_requests"."refund_amount_cents" IS NULL)
        ))
      ))
);
--> statement-breakpoint
ALTER TABLE "return_events" ADD CONSTRAINT "return_events_request_id_return_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."return_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_notes" ADD CONSTRAINT "return_notes_request_id_return_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."return_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_events_request_created" ON "return_events" USING btree ("request_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_notes_request_created" ON "return_notes" USING btree ("request_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_live_request_order_item" ON "return_requests" USING btree (LOWER(TRIM("order_number")),LOWER(TRIM("item_name"))) WHERE "return_requests"."status" IN ('Open', 'In Review', 'Approved') AND "return_requests"."removed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_requests_active_status_created" ON "return_requests" USING btree ("status","created_at") WHERE "return_requests"."removed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_requests_active_reason" ON "return_requests" USING btree ("reason") WHERE "return_requests"."removed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_requests_active_order" ON "return_requests" USING btree ("order_number") WHERE "return_requests"."removed_at" IS NULL;
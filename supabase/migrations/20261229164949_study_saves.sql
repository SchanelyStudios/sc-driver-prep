ALTER TABLE "public"."attempt_questions"
  ADD COLUMN "question_snapshot" jsonb;

ALTER TABLE "public"."profiles"
  ADD COLUMN "revision" integer NOT NULL DEFAULT 0;

ALTER TABLE "public"."profiles"
  ADD COLUMN "last_request" uuid;

ALTER TABLE "public"."profiles"
  ADD COLUMN "current_view" jsonb NOT NULL DEFAULT '{"screen": "dashboard"}'::jsonb;

ALTER TABLE "public"."profiles"
  ADD COLUMN "last_section_id" text;

ALTER TABLE "public"."study_attempts"
  ADD COLUMN "timing" jsonb;

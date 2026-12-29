CREATE TABLE "public"."study_attempts" (
  timing jsonb,
  "id"             uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "user_id"        uuid                     NOT NULL,
  "mode"           text                     NOT NULL,
  "section_id"     text,
  "bank_version"   text                     NOT NULL,
  "source_version" text                     NOT NULL,
  "status"         text                     NOT NULL DEFAULT 'in-progress'::text,
  "cursor_index"   integer                  NOT NULL DEFAULT 0,
  "revision"       bigint                   NOT NULL DEFAULT 0,
  "started_at"     timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"     timestamp with time zone NOT NULL DEFAULT now(),
  "ended_at"       timestamp with time zone,
  "correct_count"  integer,
  "graded_count"   integer,
  CONSTRAINT "study_attempts_check1" CHECK (((status = 'in-progress'::text) = (ended_at IS NULL))),
  CONSTRAINT "study_attempts_check2" CHECK ((((correct_count IS NULL) AND (graded_count IS NULL)) OR ((status = 'completed'::text) AND (correct_count IS
    NOT NULL) AND (graded_count IS NOT NULL) AND ((correct_count >= 0) AND (correct_count <= graded_count))))),
  CONSTRAINT "study_attempts_check" CHECK (((mode = 'comprehensive'::text) = (section_id IS NULL))),
  CONSTRAINT "study_attempts_cursor_index_check" CHECK ((cursor_index >= 0)),
  CONSTRAINT "study_attempts_mode_check" CHECK ((mode = ANY (ARRAY['practice'::text, 'review'::text, 'comprehensive'::text]))),
  CONSTRAINT "study_attempts_pkey" PRIMARY KEY (id),
  CONSTRAINT "study_attempts_revision_check" CHECK ((revision >= 0)),
  CONSTRAINT "study_attempts_status_check" CHECK ((status = ANY (ARRAY['in-progress'::text, 'completed'::text, 'cancelled'::text]))),
  CONSTRAINT "study_attempts_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  CONSTRAINT "study_attempts_user_id_id_key" UNIQUE (user_id, id)
);

ALTER TABLE "public"."study_attempts"
  ENABLE ROW LEVEL SECURITY;

CREATE POLICY "read_own" ON "public"."study_attempts"
  FOR SELECT
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id));

REVOKE ALL ON TABLE "public"."study_attempts" FROM "authenticated";

GRANT SELECT ON TABLE "public"."study_attempts" TO "authenticated";

REVOKE ALL ON TABLE "public"."study_attempts" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."study_attempts" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."study_attempts" TO "service_role";

REVOKE ALL ON TABLE "public"."study_attempts" FROM "anon";

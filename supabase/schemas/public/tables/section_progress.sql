CREATE TABLE "public"."section_progress" (
  "user_id"               uuid                     NOT NULL,
  "section_id"            text                     NOT NULL,
  "first_accessed_at"     timestamp with time zone,
  "last_accessed_at"      timestamp with time zone,
  "practice_completed_at" timestamp with time zone,
  "review_started_at"     timestamp with time zone,
  "review_completed_at"   timestamp with time zone,
  "first_passed_at"       timestamp with time zone,
  CONSTRAINT "section_progress_pkey" PRIMARY KEY (user_id, section_id),
  CONSTRAINT "section_progress_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(user_id) ON DELETE CASCADE
);

ALTER TABLE "public"."section_progress"
  ENABLE ROW LEVEL SECURITY;

CREATE POLICY "read_own" ON "public"."section_progress"
  FOR SELECT
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id));

REVOKE ALL ON TABLE "public"."section_progress" FROM "authenticated";

GRANT SELECT ON TABLE "public"."section_progress" TO "authenticated";

REVOKE ALL ON TABLE "public"."section_progress" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."section_progress" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."section_progress" TO "service_role";

REVOKE ALL ON TABLE "public"."section_progress" FROM "anon";

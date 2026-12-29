CREATE TABLE "public"."attempt_questions" (
  question_snapshot jsonb,
  "user_id"           uuid    NOT NULL,
  "attempt_id"        uuid    NOT NULL,
  "question_id"       text    NOT NULL,
  "question_revision" integer NOT NULL,
  "position"          integer NOT NULL,
  "choice_order"      text[]  NOT NULL,
  CONSTRAINT "attempt_questions_attempt_id_position_key" UNIQUE (attempt_id, "position"),
  CONSTRAINT "attempt_questions_choice_order_check" CHECK ((cardinality(choice_order) >= 2)),
  CONSTRAINT "attempt_questions_pkey" PRIMARY KEY (user_id, attempt_id, question_id),
  CONSTRAINT "attempt_questions_position_check" CHECK (("position" >= 0)),
  CONSTRAINT "attempt_questions_question_revision_check" CHECK ((question_revision > 0)),
  CONSTRAINT "attempt_questions_user_id_attempt_id_fkey" FOREIGN KEY (user_id, attempt_id) REFERENCES public.study_attempts(user_id, id) ON DELETE CASCADE
);

ALTER TABLE "public"."attempt_questions"
  ENABLE ROW LEVEL SECURITY;

CREATE POLICY "read_own" ON "public"."attempt_questions"
  FOR SELECT
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id));

REVOKE ALL ON TABLE "public"."attempt_questions" FROM "authenticated";

GRANT SELECT ON TABLE "public"."attempt_questions" TO "authenticated";

REVOKE ALL ON TABLE "public"."attempt_questions" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."attempt_questions" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."attempt_questions" TO "service_role";

REVOKE ALL ON TABLE "public"."attempt_questions" FROM "anon";

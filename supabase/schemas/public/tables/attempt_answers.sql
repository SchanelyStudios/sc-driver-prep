CREATE TABLE "public"."attempt_answers" (
  "user_id"            uuid                     NOT NULL,
  "attempt_id"         uuid                     NOT NULL,
  "question_id"        text                     NOT NULL,
  "selected_choice_id" text,
  "taught"             boolean                  NOT NULL DEFAULT false,
  "is_correct"         boolean,
  "checked_at"         timestamp with time zone,
  "updated_at"         timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "attempt_answers_check1" CHECK (((is_correct IS NULL) OR (checked_at IS NOT NULL))),
  CONSTRAINT "attempt_answers_check" CHECK (((NOT taught) OR (is_correct IS NULL))),
  CONSTRAINT "attempt_answers_pkey" PRIMARY KEY (user_id, attempt_id, question_id),
  CONSTRAINT "attempt_answers_user_id_attempt_id_question_id_fkey" FOREIGN KEY (user_id, attempt_id, question_id)
    REFERENCES public.attempt_questions(user_id, attempt_id, question_id) ON DELETE CASCADE
);

ALTER TABLE "public"."attempt_answers"
  ENABLE ROW LEVEL SECURITY;

CREATE POLICY "read_own" ON "public"."attempt_answers"
  FOR SELECT
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id));

REVOKE ALL ON TABLE "public"."attempt_answers" FROM "authenticated";

GRANT SELECT ON TABLE "public"."attempt_answers" TO "authenticated";

REVOKE ALL ON TABLE "public"."attempt_answers" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."attempt_answers" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."attempt_answers" TO "service_role";

REVOKE ALL ON TABLE "public"."attempt_answers" FROM "anon";

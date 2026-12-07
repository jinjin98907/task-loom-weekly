CREATE TABLE public.evaluation_plans (
  user_id UUID NOT NULL,
  plan_key TEXT NOT NULL DEFAULT '2026-2-grade4',
  entries JSONB NOT NULL DEFAULT '[]'::JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, plan_key)
);

GRANT SELECT, INSERT, UPDATE ON public.evaluation_plans TO authenticated;
GRANT ALL ON public.evaluation_plans TO service_role;

ALTER TABLE public.evaluation_plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own evaluation plans"
ON public.evaluation_plans
FOR SELECT
TO authenticated
USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users insert own evaluation plans"
ON public.evaluation_plans
FOR INSERT
TO authenticated
WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users update own evaluation plans"
ON public.evaluation_plans
FOR UPDATE
TO authenticated
USING ((SELECT auth.uid()) = user_id)
WITH CHECK ((SELECT auth.uid()) = user_id);
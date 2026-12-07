ALTER TABLE public.user_data ADD COLUMN IF NOT EXISTS progress jsonb;
ALTER TABLE public.user_data ADD COLUMN IF NOT EXISTS progress_at timestamp with time zone;
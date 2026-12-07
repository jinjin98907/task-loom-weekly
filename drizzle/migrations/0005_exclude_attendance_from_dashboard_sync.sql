CREATE OR REPLACE FUNCTION public.dashboard_without_attendance(input jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = public AS $$ SELECT CASE WHEN jsonb_typeof(input) = 'object' THEN COALESCE((SELECT jsonb_object_agg(key, CASE WHEN jsonb_typeof(value) = 'object' THEN value - 'attendance' ELSE value END) FROM jsonb_each(input)), '{}'::jsonb) ELSE '{}'::jsonb END $$;
REVOKE ALL ON FUNCTION public.dashboard_without_attendance(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dashboard_without_attendance(jsonb) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.read_dashboard_without_attendance() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$ SELECT jsonb_build_object('dashboard', public.dashboard_without_attendance(dashboard), 'dashboardAt', dashboard_at) FROM public.user_data WHERE user_id = auth.uid() $$;
REVOKE ALL ON FUNCTION public.read_dashboard_without_attendance() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_dashboard_without_attendance() TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.write_dashboard_without_attendance(payload jsonb) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE old_data jsonb; next_data jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 SELECT dashboard INTO old_data FROM public.user_data WHERE user_id = auth.uid() FOR UPDATE;
 next_data := public.dashboard_without_attendance(payload);
 IF jsonb_typeof(old_data) = 'object' THEN
   SELECT next_data || COALESCE(jsonb_object_agg(key, COALESCE(next_data->key, '{}'::jsonb) || jsonb_build_object('attendance', value->'attendance')) FILTER (WHERE jsonb_typeof(value) = 'object' AND value ? 'attendance'), '{}'::jsonb) INTO next_data FROM jsonb_each(old_data);
 END IF;
 INSERT INTO public.user_data(user_id, dashboard, dashboard_at, updated_at) VALUES(auth.uid(), next_data, now(), now()) ON CONFLICT(user_id) DO UPDATE SET dashboard = EXCLUDED.dashboard, dashboard_at = now(), updated_at = now();
END $$;
REVOKE ALL ON FUNCTION public.write_dashboard_without_attendance(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.write_dashboard_without_attendance(jsonb) TO authenticated, service_role;
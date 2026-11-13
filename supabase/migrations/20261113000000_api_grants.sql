-- The new project was created with automatic table exposure disabled.
-- RLS still controls row access; these grants allow the Supabase API to
-- evaluate the policies for authenticated users.

GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON ALL TABLES IN SCHEMA public
  TO authenticated;

GRANT USAGE, SELECT, UPDATE
  ON ALL SEQUENCES IN SCHEMA public
  TO authenticated;

-- Congregation and projection pages are intentionally public-read.
GRANT SELECT ON public.live_sessions TO anon;

-- Keep future tables usable by authenticated clients while RLS remains the
-- source of authorization.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO authenticated;

ALTER TABLE public.notas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS workspace_notas_authenticated_own ON public.notas;
DROP POLICY IF EXISTS workspace_notas_owner_boundary ON public.notas;

CREATE POLICY workspace_notas_authenticated_own
  ON public.notas
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY workspace_notas_owner_boundary
  ON public.notas
  AS RESTRICTIVE
  FOR ALL
  TO PUBLIC
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

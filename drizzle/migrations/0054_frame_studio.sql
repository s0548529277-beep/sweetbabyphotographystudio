-- Owner request 2026-12-04: "Frame" (פריים) — the photographers' workflow system (clients, contracts, photo
-- selection, album design, messages) hosted inside the admin as /admin/frame. The app itself is static
-- (public/frame/) and runs in an iframe; its documents (clients, albums, contracts, templates, settings)
-- are kept here as JSON, one row per document, admin-only. Photos and fonts stay in the browser of the
-- computer that uploaded them (too large to sync in this first version).
-- ADDITIVE ONLY, idempotent. tbl '_import' holds a one-time bundle of clients to import on first open.

CREATE TABLE IF NOT EXISTS public.frame_docs (
  tbl text NOT NULL,
  id text NOT NULL,
  data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tbl, id)
);

GRANT ALL ON public.frame_docs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.frame_docs TO authenticated;
ALTER TABLE public.frame_docs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "frame_docs_admin_all" ON public.frame_docs;
CREATE POLICY "frame_docs_admin_all" ON public.frame_docs FOR ALL TO authenticated
  USING (private.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (private.has_role(auth.uid(), 'admin'::app_role));

CREATE INDEX IF NOT EXISTS frame_docs_updated_idx ON public.frame_docs (updated_at);

NOTIFY pgrst, 'reload schema';

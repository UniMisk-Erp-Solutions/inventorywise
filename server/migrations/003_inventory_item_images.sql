-- One photo per item, kept in the database so that backups and organisation rules cover it.
CREATE TABLE public.inventory_item_images (
  item_id UUID NOT NULL PRIMARY KEY,
  org_id UUID NOT NULL,
  -- New for every photo, so that a replaced photo is loaded again.
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  data BYTEA NOT NULL CHECK (length(data) BETWEEN 1 AND 2097152),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (org_id, item_id) REFERENCES public.inventory_items (org_id, id) ON DELETE CASCADE
);

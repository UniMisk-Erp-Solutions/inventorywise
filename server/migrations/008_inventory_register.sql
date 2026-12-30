-- Categories and storage places with their own details, and the record of past stock counts.
-- Items keep the name as text, so a rename updates the items too.
CREATE TABLE public.inventory_categories (
  org_id UUID NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  color TEXT NOT NULL DEFAULT '#15803d' CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  PRIMARY KEY (org_id, name)
);
CREATE TABLE public.inventory_places (
  org_id UUID NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  type TEXT NOT NULL DEFAULT 'Room' CHECK (type IN ('Warehouse', 'Room', 'Rack', 'Shelf', 'Box')),
  code TEXT,
  parent TEXT,
  capacity TEXT,
  PRIMARY KEY (org_id, name)
);
CREATE TABLE public.inventory_stock_counts (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  org_id UUID NOT NULL,
  checked INTEGER NOT NULL CHECK (checked > 0),
  differences INTEGER NOT NULL CHECK (differences >= 0),
  counted_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Inventory management: items, movements (append-only) and requests.
--
-- org_id and user ids refer to the organisations and users of the existing
-- login (Supabase). They live in another database, so they are not foreign keys;
-- the API verifies membership on every request.

CREATE TABLE public.inventory_items (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  org_id UUID NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  category TEXT,
  description TEXT,
  unit TEXT NOT NULL DEFAULT 'piece' CHECK (length(trim(unit)) > 0),
  opening_quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (opening_quantity >= 0),
  -- Maintained only by the movement trigger below. The CHECK is the last line of
  -- defence against negative stock.
  available_quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (available_quantity >= 0),
  min_stock_level NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (min_stock_level >= 0),
  storage_location TEXT,
  project TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED')),
  import_key TEXT,
  import_source JSONB,
  created_by UUID,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, id),
  UNIQUE (org_id, import_key)
);

CREATE TABLE public.inventory_requests (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  org_id UUID NOT NULL,
  item_id UUID NOT NULL,
  requested_by UUID NOT NULL,
  requested_by_name TEXT,
  person_requesting TEXT NOT NULL CHECK (length(trim(person_requesting)) > 0),
  requested_quantity NUMERIC(14,3) NOT NULL CHECK (requested_quantity > 0),
  approved_quantity NUMERIC(14,3) CHECK (approved_quantity > 0),
  issued_quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (issued_quantity >= 0),
  returned_quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (returned_quantity >= 0),
  project TEXT,
  department TEXT,
  location TEXT,
  required_date DATE,
  reason TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN (
    'PENDING', 'APPROVED', 'REJECTED', 'PARTIALLY_ISSUED', 'ISSUED', 'CLOSED', 'CANCELLED'
  )),
  approved_by UUID,
  approved_by_name TEXT,
  approved_at TIMESTAMPTZ,
  approval_notes TEXT,
  issued_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, item_id, id),
  FOREIGN KEY (org_id, item_id) REFERENCES public.inventory_items (org_id, id) ON DELETE RESTRICT,
  CHECK (approved_quantity IS NULL OR approved_quantity <= requested_quantity),
  CHECK (issued_quantity <= COALESCE(approved_quantity, 0)),
  CHECK (returned_quantity <= issued_quantity)
);

CREATE TABLE public.inventory_movements (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  seq BIGINT GENERATED ALWAYS AS IDENTITY,
  org_id UUID NOT NULL,
  item_id UUID NOT NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN (
    'STOCK_IN', 'ISSUE', 'RETURN', 'DAMAGED', 'LOST', 'ADJUSTMENT'
  )),
  -- Always positive, except ADJUSTMENT which is signed.
  quantity NUMERIC(14,3) NOT NULL,
  -- Effect on available stock.
  quantity_change NUMERIC(14,3) NOT NULL GENERATED ALWAYS AS (
    CASE WHEN movement_type IN ('ISSUE', 'DAMAGED', 'LOST') THEN -quantity ELSE quantity END
  ) STORED,
  balance_after NUMERIC(14,3) NOT NULL,
  person_requesting TEXT,
  handled_by TEXT,
  reference TEXT,
  project TEXT,
  department TEXT,
  location TEXT,
  movement_date DATE NOT NULL DEFAULT CURRENT_DATE,
  reason TEXT,
  notes TEXT,
  request_id UUID,
  created_by UUID NOT NULL,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (org_id, item_id) REFERENCES public.inventory_items (org_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (org_id, item_id, request_id)
    REFERENCES public.inventory_requests (org_id, item_id, id) ON DELETE RESTRICT,
  CHECK (quantity > 0 OR (movement_type = 'ADJUSTMENT' AND quantity <> 0)),
  CHECK (movement_type <> 'ISSUE' OR request_id IS NOT NULL)
);

-- Who changed items and requests (stock changes are in inventory_movements).
CREATE TABLE public.inventory_audit_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  org_id UUID NOT NULL,
  user_id UUID,
  user_name TEXT,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id UUID,
  meta JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_inventory_items_org_name ON public.inventory_items (org_id, lower(name));
CREATE INDEX idx_inventory_movements_item ON public.inventory_movements (org_id, item_id, seq DESC);
CREATE INDEX idx_inventory_movements_org ON public.inventory_movements (org_id, seq DESC);
CREATE INDEX idx_inventory_movements_request ON public.inventory_movements (request_id);
CREATE INDEX idx_inventory_requests_org ON public.inventory_requests (org_id, status, created_at DESC);
CREATE INDEX idx_inventory_requests_item ON public.inventory_requests (org_id, item_id);
CREATE INDEX idx_inventory_audit_logs_org ON public.inventory_audit_logs (org_id, created_at DESC);

-- A new item starts at its opening quantity, whatever the caller sends.
CREATE FUNCTION public.inventory_item_before_insert() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  NEW.available_quantity := NEW.opening_quantity;
  RETURN NEW;
END;
$$;

CREATE TRIGGER inventory_item_before_insert BEFORE INSERT ON public.inventory_items
  FOR EACH ROW EXECUTE FUNCTION public.inventory_item_before_insert();

-- Quantities may only change through a movement (which runs one trigger deeper).
CREATE FUNCTION public.inventory_item_before_update() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.opening_quantity <> OLD.opening_quantity OR NEW.org_id <> OLD.org_id THEN
    RAISE EXCEPTION 'Opening quantity and organisation cannot be changed; record an adjustment';
  END IF;
  IF NEW.available_quantity <> OLD.available_quantity AND pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'Stock can only be changed by recording a movement';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER inventory_item_before_update BEFORE UPDATE ON public.inventory_items
  FOR EACH ROW EXECUTE FUNCTION public.inventory_item_before_update();

-- Applies the movement to the item. The UPDATE takes the row lock, so concurrent
-- movements on one item are applied one after another.
CREATE FUNCTION public.inventory_movement_before_insert() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  change NUMERIC(14,3);
BEGIN
  change := CASE WHEN NEW.movement_type IN ('ISSUE', 'DAMAGED', 'LOST')
    THEN -NEW.quantity ELSE NEW.quantity END;

  UPDATE public.inventory_items
    SET available_quantity = available_quantity + change
    WHERE id = NEW.item_id AND org_id = NEW.org_id
    RETURNING available_quantity INTO NEW.balance_after;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inventory item not found';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER inventory_movement_before_insert BEFORE INSERT ON public.inventory_movements
  FOR EACH ROW EXECUTE FUNCTION public.inventory_movement_before_insert();

CREATE FUNCTION public.inventory_history_is_permanent() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is a permanent record and cannot be changed or deleted', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER inventory_movements_permanent BEFORE UPDATE OR DELETE ON public.inventory_movements
  FOR EACH ROW EXECUTE FUNCTION public.inventory_history_is_permanent();
CREATE TRIGGER inventory_movements_no_truncate BEFORE TRUNCATE ON public.inventory_movements
  FOR EACH STATEMENT EXECUTE FUNCTION public.inventory_history_is_permanent();
CREATE TRIGGER inventory_audit_logs_permanent BEFORE UPDATE OR DELETE ON public.inventory_audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.inventory_history_is_permanent();

CREATE FUNCTION public.inventory_request_before_update() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER inventory_request_before_update BEFORE UPDATE ON public.inventory_requests
  FOR EACH ROW EXECUTE FUNCTION public.inventory_request_before_update();

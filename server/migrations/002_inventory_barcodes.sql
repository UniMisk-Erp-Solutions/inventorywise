-- Barcodes, permanent location history and protection against double submission.

ALTER TABLE public.inventory_items
  ADD COLUMN barcode TEXT CHECK (barcode ~ '^[!-~]([ -~]{0,98}[!-~])?$'),
  ADD COLUMN notes TEXT;

-- Archived items keep their barcode, so it cannot be given to a second product.
CREATE UNIQUE INDEX inventory_items_org_barcode_key
  ON public.inventory_items (org_id, barcode) WHERE barcode IS NOT NULL;

-- One id per confirmed form. A repeated submission has the same id and is refused.
ALTER TABLE public.inventory_movements ADD COLUMN operation_id UUID;
CREATE UNIQUE INDEX inventory_movements_operation_key
  ON public.inventory_movements (org_id, operation_id) WHERE operation_id IS NOT NULL;

CREATE TABLE public.inventory_location_changes (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  seq BIGINT GENERATED ALWAYS AS IDENTITY,
  org_id UUID NOT NULL,
  item_id UUID NOT NULL,
  -- Filled in by the trigger below from the item itself.
  from_location TEXT,
  to_location TEXT NOT NULL CHECK (length(trim(to_location)) > 0),
  quantity NUMERIC(14,3) NOT NULL,
  change_date DATE NOT NULL DEFAULT CURRENT_DATE,
  person_responsible TEXT NOT NULL,
  reason TEXT NOT NULL,
  notes TEXT,
  operation_id UUID,
  created_by UUID NOT NULL,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (org_id, item_id) REFERENCES public.inventory_items (org_id, id) ON DELETE RESTRICT
);
CREATE INDEX idx_inventory_location_changes_item
  ON public.inventory_location_changes (org_id, item_id, seq DESC);
CREATE UNIQUE INDEX inventory_location_changes_operation_key
  ON public.inventory_location_changes (org_id, operation_id) WHERE operation_id IS NOT NULL;

CREATE FUNCTION public.inventory_location_change_before_insert() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  SELECT storage_location, available_quantity INTO NEW.from_location, NEW.quantity
    FROM public.inventory_items WHERE id = NEW.item_id AND org_id = NEW.org_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inventory item not found';
  END IF;
  UPDATE public.inventory_items SET storage_location = NEW.to_location
    WHERE id = NEW.item_id AND org_id = NEW.org_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER inventory_location_change_before_insert BEFORE INSERT ON public.inventory_location_changes
  FOR EACH ROW EXECUTE FUNCTION public.inventory_location_change_before_insert();
CREATE TRIGGER inventory_location_changes_permanent BEFORE UPDATE OR DELETE ON public.inventory_location_changes
  FOR EACH ROW EXECUTE FUNCTION public.inventory_history_is_permanent();
CREATE TRIGGER inventory_location_changes_no_truncate BEFORE TRUNCATE ON public.inventory_location_changes
  FOR EACH STATEMENT EXECUTE FUNCTION public.inventory_history_is_permanent();

-- As in 001, and the location may now only change through a location change.
CREATE OR REPLACE FUNCTION public.inventory_item_before_update() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.opening_quantity <> OLD.opening_quantity OR NEW.org_id <> OLD.org_id THEN
    RAISE EXCEPTION 'Opening quantity and organisation cannot be changed; record an adjustment';
  END IF;
  IF NEW.available_quantity <> OLD.available_quantity AND pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'Stock can only be changed by recording a movement';
  END IF;
  IF NEW.storage_location IS DISTINCT FROM OLD.storage_location AND pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'The location can only be changed by recording a location change';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

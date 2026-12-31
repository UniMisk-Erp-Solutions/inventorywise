-- History stays append-only, with one exception: an admin deleting an item for good also removes
-- that item's movements and location changes. The delete names the item for its own transaction only.
CREATE OR REPLACE FUNCTION public.inventory_history_is_permanent() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND TG_TABLE_NAME IN ('inventory_movements', 'inventory_location_changes') THEN
    IF OLD.item_id::text = current_setting('inventory.deleting_item', true) THEN
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION '% is a permanent record and cannot be changed or deleted', TG_TABLE_NAME;
END;
$$;

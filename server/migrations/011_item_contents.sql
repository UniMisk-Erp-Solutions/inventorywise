-- Items inside another item, such as the things in a box. One level only.
ALTER TABLE public.inventory_items ADD COLUMN parent_id UUID CHECK (parent_id <> id);
ALTER TABLE public.inventory_items ADD CONSTRAINT inventory_items_parent_fkey
  FOREIGN KEY (org_id, parent_id) REFERENCES public.inventory_items (org_id, id) ON DELETE SET NULL (parent_id);
CREATE INDEX inventory_items_parent ON public.inventory_items (org_id, parent_id) WHERE parent_id IS NOT NULL;

-- When a box is moved, what is inside moves with it, and each move is recorded.
CREATE FUNCTION public.inventory_move_contents() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.inventory_location_changes (org_id, item_id, to_location, change_date, person_responsible,
    reason, notes, created_by, created_by_name)
  SELECT NEW.org_id, c.id, NEW.to_location, NEW.change_date, NEW.person_responsible,
         'Moved with its box', NEW.notes, NEW.created_by, NEW.created_by_name
    FROM public.inventory_items c
   WHERE c.org_id = NEW.org_id AND c.parent_id = NEW.item_id AND c.storage_location IS DISTINCT FROM NEW.to_location;
  RETURN NULL;
END;
$$;
CREATE TRIGGER inventory_location_changes_contents AFTER INSERT ON public.inventory_location_changes
  FOR EACH ROW EXECUTE FUNCTION public.inventory_move_contents();

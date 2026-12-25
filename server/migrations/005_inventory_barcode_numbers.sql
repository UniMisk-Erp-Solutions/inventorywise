-- The last number used for a generated barcode. It only goes up, so a printed code is never given to another item.
CREATE TABLE public.inventory_barcode_numbers (
  org_id UUID NOT NULL PRIMARY KEY,
  last_number INTEGER NOT NULL CHECK (last_number > 0)
);

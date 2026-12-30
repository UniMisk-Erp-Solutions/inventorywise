-- A photo is kept either here or in S3 storage, where the row holds only its key.
ALTER TABLE public.inventory_item_images
  ALTER COLUMN data DROP NOT NULL,
  ADD COLUMN object_key TEXT,
  ADD CONSTRAINT inventory_item_images_one_place CHECK ((data IS NULL) <> (object_key IS NULL));

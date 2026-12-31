--
-- PostgreSQL database dump
--

\restrict 6949H2ex6ToPjih3IAqQSKJBA1tj0he8ha3aNn0RKGGgExkdo3FJHkXQD8Q2Y3c

-- Dumped from database version 18.7
-- Dumped by pg_dump version 18.7

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: inventory_history_is_permanent(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.inventory_history_is_permanent() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' AND TG_TABLE_NAME IN ('inventory_movements', 'inventory_location_changes') THEN
    IF OLD.item_id::text = current_setting('inventory.deleting_item', true) THEN
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION '% is a permanent record and cannot be changed or deleted', TG_TABLE_NAME;
END;
$$;


--
-- Name: inventory_item_before_insert(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.inventory_item_before_insert() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.available_quantity := NEW.opening_quantity;
  RETURN NEW;
END;
$$;


--
-- Name: inventory_item_before_update(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.inventory_item_before_update() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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


--
-- Name: inventory_location_change_before_insert(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.inventory_location_change_before_insert() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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


--
-- Name: inventory_movement_before_insert(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.inventory_movement_before_insert() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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


--
-- Name: inventory_request_before_update(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.inventory_request_before_update() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: inventory_audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    user_id uuid,
    user_name text,
    action text NOT NULL,
    entity text NOT NULL,
    entity_id uuid,
    meta jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: inventory_barcode_numbers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_barcode_numbers (
    org_id uuid NOT NULL,
    last_number integer NOT NULL,
    CONSTRAINT inventory_barcode_numbers_last_number_check CHECK ((last_number > 0))
);


--
-- Name: inventory_categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_categories (
    org_id uuid NOT NULL,
    name text NOT NULL,
    color text DEFAULT '#15803d'::text NOT NULL,
    CONSTRAINT inventory_categories_color_check CHECK ((color ~ '^#[0-9a-fA-F]{6}$'::text)),
    CONSTRAINT inventory_categories_name_check CHECK ((length(TRIM(BOTH FROM name)) > 0))
);


--
-- Name: inventory_item_images; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_item_images (
    item_id uuid NOT NULL,
    org_id uuid NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    content_type text NOT NULL,
    data bytea,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    object_key text,
    CONSTRAINT inventory_item_images_content_type_check CHECK ((content_type = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text]))),
    CONSTRAINT inventory_item_images_data_check CHECK (((length(data) >= 1) AND (length(data) <= 2097152))),
    CONSTRAINT inventory_item_images_one_place CHECK (((data IS NULL) <> (object_key IS NULL)))
);


--
-- Name: inventory_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    name text NOT NULL,
    category text,
    description text,
    unit text DEFAULT 'piece'::text NOT NULL,
    opening_quantity numeric(14,3) DEFAULT 0 NOT NULL,
    available_quantity numeric(14,3) DEFAULT 0 NOT NULL,
    min_stock_level numeric(14,3) DEFAULT 0 NOT NULL,
    storage_location text,
    project text,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    import_key text,
    import_source jsonb,
    created_by uuid,
    created_by_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    barcode text,
    notes text,
    CONSTRAINT inventory_items_available_quantity_check CHECK ((available_quantity >= (0)::numeric)),
    CONSTRAINT inventory_items_barcode_check CHECK ((barcode ~ '^[!-~]([ -~]{0,98}[!-~])?$'::text)),
    CONSTRAINT inventory_items_min_stock_level_check CHECK ((min_stock_level >= (0)::numeric)),
    CONSTRAINT inventory_items_name_check CHECK ((length(TRIM(BOTH FROM name)) > 0)),
    CONSTRAINT inventory_items_opening_quantity_check CHECK ((opening_quantity >= (0)::numeric)),
    CONSTRAINT inventory_items_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'ARCHIVED'::text]))),
    CONSTRAINT inventory_items_unit_check CHECK ((length(TRIM(BOTH FROM unit)) > 0))
);


--
-- Name: inventory_location_changes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_location_changes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    seq bigint NOT NULL,
    org_id uuid NOT NULL,
    item_id uuid NOT NULL,
    from_location text,
    to_location text NOT NULL,
    quantity numeric(14,3) NOT NULL,
    change_date date DEFAULT CURRENT_DATE NOT NULL,
    person_responsible text NOT NULL,
    reason text NOT NULL,
    notes text,
    operation_id uuid,
    created_by uuid NOT NULL,
    created_by_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT inventory_location_changes_to_location_check CHECK ((length(TRIM(BOTH FROM to_location)) > 0))
);


--
-- Name: inventory_location_changes_seq_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.inventory_location_changes ALTER COLUMN seq ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.inventory_location_changes_seq_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: inventory_movements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_movements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    seq bigint NOT NULL,
    org_id uuid NOT NULL,
    item_id uuid NOT NULL,
    movement_type text NOT NULL,
    quantity numeric(14,3) NOT NULL,
    quantity_change numeric(14,3) GENERATED ALWAYS AS (
CASE
    WHEN (movement_type = ANY (ARRAY['ISSUE'::text, 'DAMAGED'::text, 'LOST'::text])) THEN (- quantity)
    ELSE quantity
END) STORED NOT NULL,
    balance_after numeric(14,3) NOT NULL,
    person_requesting text,
    handled_by text,
    reference text,
    project text,
    department text,
    location text,
    movement_date date DEFAULT CURRENT_DATE NOT NULL,
    reason text,
    notes text,
    request_id uuid,
    created_by uuid NOT NULL,
    created_by_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    operation_id uuid,
    CONSTRAINT inventory_movements_check CHECK (((quantity > (0)::numeric) OR ((movement_type = 'ADJUSTMENT'::text) AND (quantity <> (0)::numeric)))),
    CONSTRAINT inventory_movements_check1 CHECK (((movement_type <> 'ISSUE'::text) OR (request_id IS NOT NULL))),
    CONSTRAINT inventory_movements_movement_type_check CHECK ((movement_type = ANY (ARRAY['STOCK_IN'::text, 'ISSUE'::text, 'RETURN'::text, 'DAMAGED'::text, 'LOST'::text, 'ADJUSTMENT'::text])))
);


--
-- Name: inventory_movements_seq_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.inventory_movements ALTER COLUMN seq ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.inventory_movements_seq_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: inventory_places; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_places (
    org_id uuid NOT NULL,
    name text NOT NULL,
    type text DEFAULT 'Room'::text NOT NULL,
    code text,
    parent text,
    capacity text,
    CONSTRAINT inventory_places_name_check CHECK ((length(TRIM(BOTH FROM name)) > 0)),
    CONSTRAINT inventory_places_type_check CHECK ((type = ANY (ARRAY['Warehouse'::text, 'Room'::text, 'Rack'::text, 'Shelf'::text, 'Box'::text])))
);


--
-- Name: inventory_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    item_id uuid NOT NULL,
    requested_by uuid NOT NULL,
    requested_by_name text,
    person_requesting text NOT NULL,
    requested_quantity numeric(14,3) NOT NULL,
    approved_quantity numeric(14,3),
    issued_quantity numeric(14,3) DEFAULT 0 NOT NULL,
    returned_quantity numeric(14,3) DEFAULT 0 NOT NULL,
    project text,
    department text,
    location text,
    required_date date,
    reason text,
    notes text,
    status text DEFAULT 'PENDING'::text NOT NULL,
    approved_by uuid,
    approved_by_name text,
    approved_at timestamp with time zone,
    approval_notes text,
    issued_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    issue_type text DEFAULT 'OUTSIDE'::text NOT NULL,
    CONSTRAINT inventory_requests_approved_quantity_check CHECK ((approved_quantity > (0)::numeric)),
    CONSTRAINT inventory_requests_check CHECK (((approved_quantity IS NULL) OR (approved_quantity <= requested_quantity))),
    CONSTRAINT inventory_requests_check1 CHECK ((issued_quantity <= COALESCE(approved_quantity, (0)::numeric))),
    CONSTRAINT inventory_requests_check2 CHECK ((returned_quantity <= issued_quantity)),
    CONSTRAINT inventory_requests_issue_type_check CHECK ((issue_type = ANY (ARRAY['OUTSIDE'::text, 'OFFICE'::text, 'PERMANENT'::text]))),
    CONSTRAINT inventory_requests_issued_quantity_check CHECK ((issued_quantity >= (0)::numeric)),
    CONSTRAINT inventory_requests_office_location CHECK (((issue_type <> 'OFFICE'::text) OR (length(TRIM(BOTH FROM COALESCE(location, ''::text))) > 0))),
    CONSTRAINT inventory_requests_person_requesting_check CHECK ((length(TRIM(BOTH FROM person_requesting)) > 0)),
    CONSTRAINT inventory_requests_requested_quantity_check CHECK ((requested_quantity > (0)::numeric)),
    CONSTRAINT inventory_requests_returned_quantity_check CHECK ((returned_quantity >= (0)::numeric)),
    CONSTRAINT inventory_requests_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'APPROVED'::text, 'REJECTED'::text, 'PARTIALLY_ISSUED'::text, 'ISSUED'::text, 'CLOSED'::text, 'CANCELLED'::text])))
);


--
-- Name: inventory_stock_counts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_stock_counts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    org_id uuid NOT NULL,
    checked integer NOT NULL,
    differences integer NOT NULL,
    counted_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT inventory_stock_counts_checked_check CHECK ((checked > 0)),
    CONSTRAINT inventory_stock_counts_differences_check CHECK ((differences >= 0))
);


--
-- Name: preview_state_version_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.preview_state_version_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    name text NOT NULL,
    applied_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Data for Name: inventory_audit_logs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.inventory_audit_logs (id, org_id, user_id, user_name, action, entity, entity_id, meta, created_at) FROM stdin;
0ced3938-0cf2-4ad5-bc12-891d3a5f4173	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Electrical", "name": "Electrical", "color": "#15803d"}	2026-12-30 12:28:18.101352+00
d0e2c99b-f159-4593-ad19-850543a00469	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Computer", "name": "Computer", "color": "#1d4ed8"}	2026-12-30 12:28:18.1243+00
27b040c9-194f-41b1-b9af-ac27de34d346	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Stall", "name": "Stall", "color": "#6d28d9"}	2026-12-30 12:28:18.184551+00
bf3cc2c9-9075-443b-a869-6e464e9b1cce	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Laminate", "name": "Laminate", "color": "#b45309"}	2026-12-30 12:28:18.250171+00
b339ec15-3150-4ba5-828e-e9b903009afd	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Raw", "name": "Raw", "color": "#157d7f"}	2026-12-30 12:28:18.261076+00
0fdcd3e1-25a5-413e-aad6-d13448dcd80d	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Light", "name": "Light", "color": "#5b6b63"}	2026-12-30 12:28:18.276082+00
3c4afb4d-3026-423a-8431-1412aaa5dc90	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "SSD", "name": "SSD", "color": "#5b6b63"}	2026-12-30 12:28:18.288186+00
9b37aa46-fc67-4913-9d31-5114e89c746e	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "DVD", "name": "DVD", "color": "#5b6b63"}	2026-12-30 12:28:18.311805+00
8a236e5c-d04b-40e0-8d9f-747f0c14b78e	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Hard drive", "name": "Hard drive", "color": "#5b6b63"}	2026-12-30 12:28:18.331527+00
e3f5bf7c-0cd3-452f-a750-b029f56554d1	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Laptop", "name": "Laptop", "color": "#5b6b63"}	2026-12-30 12:28:18.345138+00
3b921b00-b4a6-449a-a523-efae885c1aa7	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "CPU", "name": "CPU", "color": "#5b6b63"}	2026-12-30 12:28:18.357213+00
e95e0675-49f2-426e-b49c-00bd3d47a155	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_places	\N	{"old": "Godown A", "code": "GA", "name": "Godown A", "type": "Warehouse", "parent": null, "capacity": null}	2026-12-30 12:28:18.394524+00
0b03b86c-2745-4b77-8798-71bc6c35ec77	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_places	\N	{"old": "Rack 1", "code": "R1", "name": "Rack 1", "type": "Rack", "parent": "Godown A", "capacity": null}	2026-12-30 12:28:18.412087+00
2c69d27f-1ca8-4c44-a834-5416b458a159	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_places	\N	{"old": "Rack 2", "code": "R2", "name": "Rack 2", "type": "Rack", "parent": "Godown A", "capacity": null}	2026-12-30 12:28:18.427696+00
e544303f-2a2e-4e38-a411-6c1d3e5aa103	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_places	\N	{"old": "godown B", "code": null, "name": "godown B", "type": "Room", "parent": null, "capacity": null}	2026-12-30 12:28:18.436888+00
4cf1d202-3f2a-4c33-971a-513e1afb80fb	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_places	\N	{"old": "A1", "code": null, "name": "A1", "type": "Room", "parent": null, "capacity": null}	2026-12-30 12:28:18.467608+00
48fdac25-129f-4b7a-9d2c-4698740d62f8	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_places	\N	{"old": "Location:F2", "code": null, "name": "Location:F2", "type": "Room", "parent": null, "capacity": null}	2026-12-30 12:28:18.483604+00
a5d16705-a598-442e-a471-c2d493269804	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_places	\N	{"old": "F2", "code": null, "name": "F2", "type": "Room", "parent": null, "capacity": null}	2026-12-30 12:28:18.495984+00
3a85c9c7-9fb7-4435-b514-385a765ec761	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_places	\N	{"old": "F1", "code": null, "name": "F1", "type": "Room", "parent": null, "capacity": null}	2026-12-30 12:28:18.519974+00
9c9e89bc-2b55-4b65-bf5a-20a7e66ccf94	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_places	\N	{"old": "A3", "code": null, "name": "A3", "type": "Room", "parent": null, "capacity": null}	2026-12-30 12:28:18.537271+00
7e6ffe4e-0ffe-4b20-b5e7-9ab57106e509	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_places	\N	{"old": "B3", "code": null, "name": "B3", "type": "Room", "parent": null, "capacity": null}	2026-12-30 12:28:18.565406+00
e627a90c-9e50-41ea-b1cd-5fabcd4799fa	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_places	\N	{"old": "G1", "code": null, "name": "G1", "type": "Room", "parent": null, "capacity": null}	2026-12-30 12:28:18.577622+00
49027bfa-2926-4acd-bb2d-ab0c7f5b832d	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_places	\N	{"old": "B1", "code": null, "name": "B1", "type": "Room", "parent": null, "capacity": null}	2026-12-30 12:28:18.587051+00
468b26c4-c991-4f3a-ba83-34452121fda6	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_places	\N	{"old": "Meeting room", "code": null, "name": "Meeting room", "type": "Room", "parent": null, "capacity": null}	2026-12-30 12:28:18.602681+00
d53a2bc5-ae9f-47d6-b46d-75d4a255565d	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_places	\N	{"old": "H2", "code": null, "name": "H2", "type": "Room", "parent": null, "capacity": null}	2026-12-30 12:28:18.612327+00
9547254b-c403-4e6e-9050-a381392fbe28	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_places	\N	{"old": "Preet's drower", "code": null, "name": "Preet's drower", "type": "Room", "parent": null, "capacity": null}	2026-12-30 12:28:18.628072+00
2917d1f1-20ac-424e-99d5-28858e04e5d4	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_places	\N	{"old": "D1", "code": null, "name": "D1", "type": "Room", "parent": null, "capacity": null}	2026-12-30 12:28:18.64107+00
182297ae-49b9-47da-9962-e18b3d1c8d25	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_places	\N	{"old": "E2", "code": null, "name": "E2", "type": "Room", "parent": null, "capacity": null}	2026-12-30 12:28:18.652553+00
2cc8e018-611e-44e8-84eb-64bee45903d3	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	create	inventory_item	88940db8-b9a8-4c66-9042-1db18cab1a9a	{"name": "Soldering Stand", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": null, "description": null, "min_stock_level": 0, "opening_quantity": 1, "storage_location": "white box"}	2026-12-30 12:51:38.344723+00
63bdd19b-7259-4213-a318-5c1d1ca1fd2a	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	create	inventory_item	4bc5df44-4b24-459b-a15e-988e433f08dd	{"name": "mouse box and smart plug box", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": null, "description": null, "min_stock_level": 0, "opening_quantity": 2, "storage_location": "G2"}	2026-12-30 12:59:05.726054+00
6adc5e31-76f6-4726-8358-3d6a7f8e1d27	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	9d53e737-164b-4d51-b09d-e1a476321003	{"after": {"name": "Cable hole manager", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": null, "description": null, "min_stock_level": 0}, "before": {"name": "Cable hole manager", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": null, "description": null, "min_stock_level": 0}}	2026-12-31 06:29:24.71628+00
5a92a1bb-4877-4a7e-b56b-e98847b5883d	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	delete	inventory_item	0e9bce8e-fdbc-42e6-a50f-32293072788b	{"name": "Sunmica strip"}	2026-12-31 06:46:02.076736+00
b45a2f80-223f-4490-bddb-ba0e9b65b407	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	delete	inventory_item	608a0736-2b61-40e8-98f3-3c6588a5b91d	{"name": "MAC"}	2026-12-31 06:46:26.690976+00
7de5ed2f-0b93-44ed-a858-e070f26ac13a	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	delete	inventory_item	9cf5489b-9b2e-4eb8-aa78-708eea655881	{"name": "Cables"}	2026-12-31 06:48:51.503212+00
877a9605-5a89-46f4-991c-e690d2a13ea3	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	delete	inventory_item	6222a444-b763-485c-8c1e-dae78fa0813d	{"name": "Exhibition panel"}	2026-12-31 06:48:59.809893+00
97476e0b-5341-4d0d-ab05-cb28c6a3b436	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	0e785fb4-e5fa-4844-a6fb-8ed23d79d99a	{"category": {"to": "Other", "from": null}}	2026-12-31 06:51:13.334333+00
2ca8069c-d510-4325-8406-9730e4055528	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	80f83bd3-32e7-4a18-bf62-f99bb72e995e	{"category": {"to": "Hardware and tools", "from": null}}	2026-12-31 06:51:13.334333+00
82b0d177-ce06-48f7-b18d-2f913c692a6e	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	9488751e-9ce8-4f13-a123-e778c1630e9d	{"category": {"to": "Other", "from": null}}	2026-12-31 06:51:13.334333+00
78b5c774-0e3d-4ce7-a586-65719e78214f	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	9d53e737-164b-4d51-b09d-e1a476321003	{"category": {"to": "Hardware and tools", "from": null}}	2026-12-31 06:51:13.334333+00
9576e8da-ea70-46c9-a778-e56a53ef0458	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	bd1b5554-7123-45c0-98d6-d09c3c5437cc	{"category": {"to": "Adapter", "from": null}}	2026-12-31 06:51:13.334333+00
110ae52d-84bb-436e-8d23-e77c6eff001d	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	e4f46626-c043-4263-a289-fd98a3c47819	{"category": {"to": "Adapter", "from": null}}	2026-12-31 06:51:13.334333+00
773d88bd-bbe3-4777-a048-ed9278213f85	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	b8d7a700-0baa-4965-b17e-d2fc116e1d97	{"category": {"to": "Adapter", "from": null}}	2026-12-31 06:51:13.334333+00
599f848f-a6ea-4d1d-9b72-bc3395586b63	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	2de83ac2-6a8e-4388-847c-c358bc229129	{"category": {"to": "Hardware and tools", "from": null}}	2026-12-31 06:51:13.334333+00
6533a9be-3f3f-4563-9512-6e8c14571b0f	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	1eb5eff3-60e4-4630-a51c-d9d4bebf2c76	{"category": {"to": "Hardware and tools", "from": null}}	2026-12-31 06:51:13.334333+00
0dd3dd5f-6812-4f4a-98f6-7f7423b549d8	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	6b4e84e2-e0d6-43c2-afad-d7dddc27f2f4	{"category": {"to": "Adapter", "from": null}}	2026-12-31 06:51:13.334333+00
8745010b-60cc-407b-ade4-3f729b9b5045	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	f41ec593-f3ad-4061-a235-7318b7d65238	{"category": {"to": "Hardware and tools", "from": null}}	2026-12-31 06:51:13.334333+00
a3bad04f-7cbe-4efc-872b-eaac0b70726a	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	39cbf970-428c-4105-a860-a75e1701a244	{"category": {"to": "Hardware and tools", "from": null}}	2026-12-31 06:51:13.334333+00
0d3dd731-080c-4626-914b-5ac4892e1257	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	9eabd392-017b-43ed-8cdd-ecd28e1c5e8e	{"category": {"to": "Laptop", "from": null}}	2026-12-31 06:51:13.334333+00
0691e1c2-a8ee-4bc3-ae23-91e0b6ee3fa2	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	b8234907-f2dd-4bb8-afed-bbd759fa2a25	{"category": {"to": "Hardware and tools", "from": null}}	2026-12-31 06:51:13.334333+00
1cc394ce-fe35-4308-af12-bfd392523a1a	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	21ad943f-af1d-40db-b78e-54a7aece512c	{"category": {"to": "Hard drive", "from": null}}	2026-12-31 06:51:13.334333+00
5055fe6d-1b62-4f13-ba2b-1d30a41502dd	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	56405c96-9fef-4ea5-8fb7-d379332dfb25	{"category": {"to": "Hard drive", "from": null}}	2026-12-31 06:51:13.334333+00
a59eab1f-bb34-49e3-8580-2506e68e544f	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	519de129-7907-4017-b647-509797e8e00b	{"category": {"to": "Other", "from": null}}	2026-12-31 06:51:13.334333+00
a35d4a15-8571-4fa4-ac6f-81351ed650f6	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	d72b6dda-47dc-4da1-8e90-530f593f7729	{"category": {"to": "Adapter", "from": null}}	2026-12-31 06:51:13.334333+00
22d10161-7160-44dc-9315-1ffb9c192990	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	aa255e10-fac2-41a4-908e-c07f2dbd651a	{"category": {"to": "Cable", "from": null}}	2026-12-31 06:51:13.334333+00
6d2a88ef-11d4-4703-83ee-17dd2b0c910a	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	42930cf9-c392-40b6-8096-ac48caa0beef	{"category": {"to": "Network", "from": null}}	2026-12-31 06:51:13.334333+00
1187d4be-a0d9-47ea-8639-35d22d616ac9	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	6c8cc7ec-440a-4056-8645-a7d7c6ac3bd7	{"category": {"to": "Cable", "from": null}}	2026-12-31 06:51:13.334333+00
5c5e1267-711c-4ec2-a9e6-968208c6e874	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	db047c1a-fcd9-437a-b2fe-4bc766df215f	{"category": {"to": "Adapter", "from": "Electrical"}}	2026-12-31 06:51:13.334333+00
b4727ce5-2592-4fed-8882-eb8f4a16737f	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	6ac1b9d4-b494-4b48-bd70-7faf026c7c32	{"category": {"to": "Accessories", "from": null}}	2026-12-31 06:51:13.334333+00
32ff1772-3f98-4462-b34e-ef6c3fffaa76	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	4736045d-1228-4821-ab42-4cbdfaa10c42	{"category": {"to": "Cable", "from": null}}	2026-12-31 06:51:13.334333+00
52ee367e-2adc-490e-b99d-e2ab1556b0fb	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	460f57ff-4c15-4311-9018-b016d71712c9	{"category": {"to": "Cable", "from": null}}	2026-12-31 06:51:13.334333+00
9cfca86d-7c9f-4b32-bdee-4f4518cb9f2c	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	5ad97e3c-f9fc-4738-8da7-e364b7814c5e	{"category": {"to": "Cable", "from": null}}	2026-12-31 06:51:13.334333+00
435a8622-d1df-418c-9d27-765acf428f39	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	043f4246-2c9d-4527-b97b-35428440ce52	{"category": {"to": "Office", "from": null}}	2026-12-31 06:51:13.334333+00
930c96ce-cde6-469e-9042-5a665e4542c7	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	bf13580e-d2af-4fbc-a6cc-e3e5e8ce5a7e	{"category": {"to": "Electrical", "from": null}}	2026-12-31 06:51:13.334333+00
cb5663a4-ad5b-4fd2-8f20-c6048da905f7	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	d394133e-9457-4a53-89e4-183cbb97b899	{"category": {"to": "Accessories", "from": null}}	2026-12-31 06:51:13.334333+00
824d8d1f-a16f-459e-9df7-0f13f0ef64d5	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	4bc5df44-4b24-459b-a15e-988e433f08dd	{"category": {"to": "Accessories", "from": null}}	2026-12-31 06:51:13.334333+00
db90ced3-0598-474f-8ea6-4c4966cceb5e	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	e7c6115a-9db3-4201-bbed-75af42157bae	{"category": {"to": "Cable", "from": null}}	2026-12-31 06:51:13.334333+00
0fe5486e-cd4b-4e5b-8134-2c05e652e7fc	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	d35ce987-ba9a-4886-908c-b3f87a6d0309	{"category": {"to": "Network", "from": null}}	2026-12-31 06:51:13.334333+00
03fed659-cf87-4490-8f84-63bb529f1610	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	40563cce-512b-43f8-a18d-1f22e20595cf	{"category": {"to": "Laptop", "from": null}}	2026-12-31 06:51:13.334333+00
d175f029-4ef2-471f-af81-f4fa57dff8a2	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	36b6747a-84d8-4953-9ff2-9978a1e669ea	{"category": {"to": "Cable", "from": null}}	2026-12-31 06:51:13.334333+00
6039d951-8cd0-4a82-8926-619f337b7239	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	5e4d14be-efcf-480c-9af5-e520f5c97f10	{"category": {"to": "Electrical", "from": null}}	2026-12-31 06:51:13.334333+00
172fe5a8-8e41-4979-9473-2511329e1523	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	22ad7b2d-d197-48f0-89be-46281488a53b	{"category": {"to": "Accessories", "from": null}}	2026-12-31 06:51:13.334333+00
268b9cb8-e64f-4420-bba6-332caf819dd8	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	015c0aa9-7c0d-43ac-a942-749c6221d899	{"category": {"to": "Hardware and tools", "from": null}}	2026-12-31 06:51:13.334333+00
5884fcb8-8bfc-4d41-a527-d19b9051e42f	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	3df85bf1-b9ca-49ac-8757-bf2a895d1103	{"category": {"to": "Light", "from": null}}	2026-12-31 06:51:13.334333+00
38ea864c-17c0-4e07-a74a-88507c4df050	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	c46e75af-875e-47cf-aeb5-16f45daf2c0e	{"category": {"to": "Hardware and tools", "from": null}}	2026-12-31 06:51:13.334333+00
b4f82655-d910-4409-ad78-b39f34f257fb	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	d773a492-bf38-4cee-bbf3-5fdc2b52d87a	{"category": {"to": "Light", "from": null}}	2026-12-31 06:51:13.334333+00
03e7d96b-f214-4a1f-bae8-e16d84b1ad9a	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	88940db8-b9a8-4c66-9042-1db18cab1a9a	{"category": {"to": "Hardware and tools", "from": null}}	2026-12-31 06:51:13.334333+00
03589a1d-0d2d-4014-b8d7-016f3674c8ae	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	2802fde1-0732-40a9-b3ea-c2b4cd87b172	{"category": {"to": "Light", "from": "Electrical"}}	2026-12-31 06:51:13.334333+00
0c8383e1-d8d8-4dba-a9af-22759ebc1984	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	056aea8e-30dd-4a77-8c33-c126ae509a97	{"category": {"to": "Adapter", "from": null}}	2026-12-31 06:51:13.334333+00
a424cd91-5327-4833-a372-e916b0f4c9db	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	8f06335c-2a45-4afe-b996-db449420623a	{"category": {"to": "Network", "from": null}}	2026-12-31 06:51:13.334333+00
47c21aea-9b9b-4c74-bc23-96fcdc5565af	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	37902db6-34af-4eda-b0c3-4bc9e7137f40	{"category": {"to": "Electrical", "from": null}}	2026-12-31 06:51:13.334333+00
46348c18-1742-4290-af8a-7d6ab0348c87	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	90b2463c-3843-4a37-af60-909458298d8c	{"category": {"to": "Cable", "from": null}}	2026-12-31 06:51:13.334333+00
cd534e3c-eec5-4e75-a146-1800677c127f	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	35036951-b878-4383-a5f2-4f5306ee6cad	{"category": {"to": "Hardware and tools", "from": null}}	2026-12-31 06:51:13.334333+00
db52e9ae-9924-40cb-be40-e6049cd99e11	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	5473c370-ed7b-415d-8987-dd1ba5f07a1b	{"category": {"to": "Cable", "from": null}}	2026-12-31 06:51:13.334333+00
200bf50f-f378-4374-bf67-69871414b209	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	2b241e32-7d8d-4493-a195-58f3ab9eca47	{"category": {"to": "Other", "from": null}}	2026-12-31 06:51:13.334333+00
da7b3886-5545-4bfb-a03d-c44f39ebc8cd	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Other", "name": "Other", "color": "#5b6b63"}	2026-12-31 06:51:13.519058+00
d32355a2-779a-4fcd-aaba-793f5d6569d4	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Hardware and tools", "name": "Hardware and tools", "color": "#5b6b63"}	2026-12-31 06:51:13.529065+00
6b535b33-84e6-453c-ae65-d9943e10bf85	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Light", "name": "Light", "color": "#5b6b63"}	2026-12-31 06:51:13.53637+00
e9da7c35-aac8-4bf9-8ca5-d26f50fb9522	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "CPU", "name": "CPU", "color": "#5b6b63"}	2026-12-31 06:51:13.545835+00
7b90e741-6d8b-4db2-82b1-9efdd1b1cf0c	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "SSD", "name": "SSD", "color": "#5b6b63"}	2026-12-31 06:51:13.554271+00
d3fed2d6-7ae9-4dc5-95cc-8d0279056af9	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Computer", "name": "Computer", "color": "#1d4ed8"}	2026-12-31 06:51:13.562564+00
ebcd4311-bfbc-49d6-80b9-1db12e8bed9a	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Adapter", "name": "Adapter", "color": "#5b6b63"}	2026-12-31 06:51:13.571321+00
3c105210-c021-4ca0-b459-bccbba341b80	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "DVD", "name": "DVD", "color": "#5b6b63"}	2026-12-31 06:51:13.579463+00
a9f18c91-cddf-4362-a7ac-86fed2bc3c8d	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Electrical", "name": "Electrical", "color": "#15803d"}	2026-12-31 06:51:13.587839+00
6393a467-f001-439d-9715-0dc4828adb0f	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Laptop", "name": "Laptop", "color": "#5b6b63"}	2026-12-31 06:51:13.595779+00
763ebaff-257d-4a11-a674-aa9eb6b44b70	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Hard drive", "name": "Hard drive", "color": "#5b6b63"}	2026-12-31 06:51:13.604441+00
a43d9feb-4429-43c7-94f5-26c2f3c01b9f	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Cable", "name": "Cable", "color": "#5b6b63"}	2026-12-31 06:51:13.612451+00
6da0b906-fe67-4bbc-a160-c218ac6c718d	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Network", "name": "Network", "color": "#5b6b63"}	2026-12-31 06:51:13.626111+00
2bb6bbe3-d047-4303-9eec-dc1adafdf585	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Accessories", "name": "Accessories", "color": "#5b6b63"}	2026-12-31 06:51:13.637769+00
049f8325-d771-4cf4-b64d-4f55e08f0bc1	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_categories	\N	{"old": "Office", "name": "Office", "color": "#5b6b63"}	2026-12-31 06:51:13.645455+00
dc22e186-028f-488d-933e-c9c93c54c6ee	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	delete	inventory_categories	\N	{"name": "Laminate"}	2026-12-31 06:53:43.895521+00
7dd75e3b-27c0-4f81-8783-8d045058c173	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	delete	inventory_categories	\N	{"name": "Raw"}	2026-12-31 06:53:47.8653+00
ab530d41-813c-4c3b-8b94-6e1a8b6969a2	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	delete	inventory_categories	\N	{"name": "Stall"}	2026-12-31 06:53:54.786383+00
f3a4581a-b948-443c-a332-2a669ff7c39d	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	delete	inventory_places	\N	{"name": "Rack 1"}	2026-12-31 06:57:00.614869+00
16c6cc88-0afc-413e-81a7-b471ca420731	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	delete	inventory_places	\N	{"name": "Rack 2"}	2026-12-31 06:57:02.633229+00
74a23071-f125-48ce-b1a4-03837eb73c68	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	delete	inventory_places	\N	{"name": "Location:F2"}	2026-12-31 06:57:06.502555+00
c6907a39-21d6-4292-9280-235249cfcec8	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	delete	inventory_places	\N	{"name": "Godown A"}	2026-12-31 06:57:11.189213+00
c85d8d69-80ec-41cb-9754-4f81217ccd74	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	delete	inventory_item	519de129-7907-4017-b647-509797e8e00b	{"name": "HP"}	2026-12-31 07:00:23.667994+00
57546514-666c-4aa8-9d88-9793c0faea09	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	delete	inventory_places	\N	{"name": "godown B"}	2026-12-31 07:00:39.066618+00
eea59650-5389-43c7-a9c1-12f7fea2c74e	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	37902db6-34af-4eda-b0c3-4bc9e7137f40	{"after": {"name": "UPS", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Electrical", "description": null, "min_stock_level": 0}, "before": {"name": "UPS", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Electrical", "description": null, "min_stock_level": 0}}	2026-12-31 07:12:29.255294+00
5479e4c3-731d-4bf7-b2d3-f8c19ebdc5c3	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	35036951-b878-4383-a5f2-4f5306ee6cad	{"after": {"name": "Vacume", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Hardware and tools", "description": null, "min_stock_level": 0}, "before": {"name": "Vacume", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Hardware and tools", "description": null, "min_stock_level": 0}}	2026-12-31 07:13:06.927613+00
f7c9bfb6-46b1-47ba-9d47-3ac878c50c09	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	015c0aa9-7c0d-43ac-a942-749c6221d899	{"after": {"name": "screw box", "unit": "box", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Hardware and tools", "description": null, "min_stock_level": 0}, "before": {"name": "screw box", "unit": "box", "notes": null, "barcode": null, "project": null, "category": "Hardware and tools", "description": null, "min_stock_level": 0}}	2026-12-31 07:15:20.715313+00
b3f8e7af-180c-4f90-b873-33b3e3b5f4cc	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	2de83ac2-6a8e-4388-847c-c358bc229129	{"after": {"name": "Door Hinge", "unit": "Packet", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Hardware and tools", "description": null, "min_stock_level": 0}, "before": {"name": "Door Hinge", "unit": "Packet", "notes": null, "barcode": null, "project": null, "category": "Hardware and tools", "description": null, "min_stock_level": 0}}	2026-12-31 07:15:51.791372+00
3ea34e0d-54e2-425a-a1ad-17789e269f83	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	460f57ff-4c15-4311-9018-b016d71712c9	{"after": {"name": "LAN Cables", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Cable", "description": null, "min_stock_level": 0}, "before": {"name": "LAN Cables", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Cable", "description": null, "min_stock_level": 0}}	2026-12-31 07:17:37.990978+00
02dad7e2-2cb9-409f-90c9-bd66b6823b2f	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	39cbf970-428c-4105-a860-a75e1701a244	{"after": {"name": "Fan rod", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Hardware and tools", "description": null, "min_stock_level": 0}, "before": {"name": "Fan rod", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Hardware and tools", "description": null, "min_stock_level": 0}}	2026-12-31 07:18:11.29949+00
e17b97d8-d41b-4d4c-a5ab-01d2360b963d	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	2802fde1-0732-40a9-b3ea-c2b4cd87b172	{"after": {"name": "square LED light", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Light", "description": null, "min_stock_level": 0}, "before": {"name": "square LED light", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Light", "description": null, "min_stock_level": 0}}	2026-12-31 07:21:52.606333+00
c26f3efd-eb91-4b51-9041-5202add9e01b	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	b8d7a700-0baa-4965-b17e-d2fc116e1d97	{"after": {"name": "Dell Laptop Adapter", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Adapter", "description": "65W", "min_stock_level": 0}, "before": {"name": "Dell Laptop Adapter", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Adapter", "description": "65W", "min_stock_level": 0}}	2026-12-31 07:29:08.874952+00
7327b44d-8698-4bef-b9a3-b23f57128101	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	e4f46626-c043-4263-a289-fd98a3c47819	{"after": {"name": "Dell Laptop Adapter", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Adapter", "description": "90W", "min_stock_level": 0}, "before": {"name": "Dell Laptop Adapter", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Adapter", "description": "90W", "min_stock_level": 0}}	2026-12-31 07:29:39.883348+00
e4d66166-d2b8-45d1-8b61-212341a197e3	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	0c49d0b9-2026-4a8f-80f9-44466cde91ed	{"after": {"name": "Extension", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Electrical", "description": null, "min_stock_level": 0}, "before": {"name": "Extension", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Electrical", "description": null, "min_stock_level": 0}}	2026-12-31 07:31:30.631487+00
c767f0f7-305f-4d71-83d6-a5057e33ca1e	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	6ac1b9d4-b494-4b48-bd70-7faf026c7c32	{"after": {"name": "Keyboards", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Accessories", "description": null, "min_stock_level": 0}, "before": {"name": "Keyboards", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Accessories", "description": "Location:F2", "min_stock_level": 0}}	2026-12-31 07:32:12.866329+00
f3b95a30-0422-4cfc-811f-ff23cf700fc3	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	d76569f8-238f-4240-9741-dfe8f36ab8f1	{"after": {"name": "Delite PC", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Computer", "description": null, "min_stock_level": 0}, "before": {"name": "Delite PC", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Computer", "description": null, "min_stock_level": 0}}	2026-12-31 07:33:42.320871+00
ac15ae1a-f4ea-4d67-b9e8-7c8028a341e4	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	d6a8af0b-dc11-454c-857e-1087804c39f3	{"after": {"name": "Screen Thinkcenter", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Computer", "description": null, "min_stock_level": 0}, "before": {"name": "Screen Thinkcenter", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Computer", "description": null, "min_stock_level": 0}}	2026-12-31 07:34:24.770313+00
9cd96ffd-b60f-40c5-9afb-8cde563c0180	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	42ecd84b-3b9b-497e-968d-140b89a90771	{"after": {"name": "CPU", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "CPU", "description": null, "min_stock_level": 0}, "before": {"name": "CPU", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "CPU", "description": null, "min_stock_level": 0}}	2026-12-31 07:37:29.04744+00
2ad1e058-deaa-4af7-9777-e61436b83b16	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	1eb5eff3-60e4-4630-a51c-d9d4bebf2c76	{"after": {"name": "Door Magnet", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Hardware and tools", "description": null, "min_stock_level": 0}, "before": {"name": "Door Magnet", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Hardware and tools", "description": null, "min_stock_level": 0}}	2026-12-31 07:49:50.630761+00
c59a0c36-333c-4583-9093-82aa8e7aacc7	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	eb9755f7-45ac-44d5-b029-d2c8a1620a23	{"after": {"name": "Crucial", "unit": "piece", "image": "changed", "notes": null, "barcode": "SN:2003E3E36B1B MPN:CT480BX500SSD1", "project": null, "category": "SSD", "description": "480GB", "min_stock_level": 0}, "before": {"name": "Crucial", "unit": "piece", "notes": null, "barcode": "SN:2003E3E36B1B MPN:CT480BX500SSD1", "project": null, "category": "SSD", "description": "480GB", "min_stock_level": 0}}	2026-12-31 07:50:19.130114+00
f374f0d9-0ac2-41b8-a570-312d929b068f	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	15191e0a-e8f6-4d90-b731-dca322cec6ca	{"after": {"name": "DVD drive", "unit": "piece", "image": "changed", "notes": null, "barcode": "000V676534", "project": null, "category": "DVD", "description": null, "min_stock_level": 0}, "before": {"name": "DVD drive", "unit": "piece", "notes": null, "barcode": "000V676534", "project": null, "category": "DVD", "description": null, "min_stock_level": 0}}	2026-12-31 07:50:35.390252+00
5431df07-e7ce-4123-bdb6-a620666e1085	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	56405c96-9fef-4ea5-8fb7-d379332dfb25	{"after": {"name": "Hard drive working", "unit": "piece", "image": "changed", "notes": null, "barcode": "6MLP24APR13", "project": null, "category": "Hard drive", "description": "160GB", "min_stock_level": 0}, "before": {"name": "Hard drive working", "unit": "piece", "notes": null, "barcode": "6MLP24APR13", "project": null, "category": "Hard drive", "description": "160GB", "min_stock_level": 0}}	2026-12-31 07:52:30.911845+00
78b51a1a-4849-4837-be45-0673cc248ce1	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	36b6747a-84d8-4953-9ff2-9978a1e669ea	{"after": {"name": "Power Cables", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Cable", "description": null, "min_stock_level": 0}, "before": {"name": "Power Cables", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Cable", "description": null, "min_stock_level": 0}}	2026-12-31 07:53:03.138412+00
e042090d-4f06-45d0-b8aa-25c343cc7289	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	delete	inventory_item	e74bad4c-2d3c-42e3-ad2e-23af5ccab289	{"name": "lenovo"}	2026-12-31 07:53:59.697738+00
f150649a-7156-47b7-8195-eff1801b7170	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	fc325fb2-6609-4db3-8055-f00ff10a7741	{"after": {"name": "Seagate", "unit": "piece", "image": "changed", "notes": null, "barcode": "CN0N7GG6212325710LMCA06", "project": null, "category": "Hard drive", "description": "500GB", "min_stock_level": 0}, "before": {"name": "Seagate", "unit": "piece", "notes": null, "barcode": "CN0N7GG6212325710LMCA06", "project": null, "category": "Hard drive", "description": "500GB", "min_stock_level": 0}}	2026-12-31 08:03:08.172666+00
498643ba-c6ec-462a-af85-5cdc2a947e37	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	85903729-9b0b-49a5-a354-06d39001152e	{"after": {"name": "Seagate", "unit": "piece", "image": "changed", "notes": null, "barcode": "CN02C5G4SGW0098K07ZVA00", "project": null, "category": "Hard drive", "description": "1TB", "min_stock_level": 1}, "before": {"name": "Seagate", "unit": "piece", "notes": null, "barcode": "CN02C5G4SGW0098K07ZVA00", "project": null, "category": "Hard drive", "description": "1TB", "min_stock_level": 1}}	2026-12-31 08:03:36.546795+00
36cd4cda-02db-4b0c-a999-57a6b3d34916	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	b843cc7f-7ad5-4ff0-a4b6-fb89d1c1bfdc	{"after": {"name": "Seagate extension drive", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Hard drive", "description": "2TB", "min_stock_level": 0}, "before": {"name": "Seagate extension drive", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Hard drive", "description": "2TB", "min_stock_level": 0}}	2026-12-31 08:03:56.398698+00
86c863a1-78db-449a-94b4-82e066751b3a	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	22ad7b2d-d197-48f0-89be-46281488a53b	{"after": {"name": "Sata -> usb  case", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Accessories", "description": null, "min_stock_level": 0}, "before": {"name": "Sata -> usb  case", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Accessories", "description": null, "min_stock_level": 0}}	2026-12-31 09:36:52.531142+00
7b5ce7eb-a8b1-4e3c-b333-6bb25702f946	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	6b4e84e2-e0d6-43c2-afad-d7dddc27f2f4	{"after": {"name": "EPBS Adapter Universal", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Adapter", "description": null, "min_stock_level": 0}, "before": {"name": "EPBS Adapter Universal", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Adapter", "description": null, "min_stock_level": 0}}	2026-12-31 09:38:46.099531+00
50e49982-d627-4bc6-a598-53eec7de194a	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	d394133e-9457-4a53-89e4-183cbb97b899	{"after": {"name": "Mouse", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Accessories", "description": null, "min_stock_level": 0}, "before": {"name": "Mouse", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Accessories", "description": "Location:F2", "min_stock_level": 0}}	2026-12-31 09:39:59.475506+00
f23d870e-744e-4030-aa8b-b8a413d7040c	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	5ad97e3c-f9fc-4738-8da7-e364b7814c5e	{"after": {"name": "Laptop cable", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Cable", "description": null, "min_stock_level": 0}, "before": {"name": "Laptop cable", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Cable", "description": null, "min_stock_level": 0}}	2026-12-31 09:45:09.895991+00
e2caedca-f26d-465f-b88f-fb8e30a6e011	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	d35ce987-ba9a-4886-908c-b3f87a6d0309	{"after": {"name": "PCI gen 2 NIC card", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Network", "description": null, "min_stock_level": 0}, "before": {"name": "PCI gen 2 NIC card", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Network", "description": null, "min_stock_level": 0}}	2026-12-31 09:46:25.588794+00
7475f261-c364-4732-a9a7-70f2dd0c729c	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	69ae36cb-107e-4d4a-b514-9b86dade7cec	{"after": {"name": "Wall Light", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Light", "description": "Brown color", "min_stock_level": 0}, "before": {"name": "Wall Light", "unit": "pie", "notes": null, "barcode": null, "project": null, "category": "Light", "description": "Brown color", "min_stock_level": 0}}	2026-12-31 09:50:15.548617+00
0e13d347-db61-482b-88ca-5b2a4c67325c	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	043f4246-2c9d-4527-b97b-35428440ce52	{"after": {"name": "Letter Head", "unit": "box", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Office", "description": null, "min_stock_level": 0}, "before": {"name": "Letter Head", "unit": "box", "notes": null, "barcode": null, "project": null, "category": "Office", "description": null, "min_stock_level": 0}}	2026-12-31 09:53:05.888233+00
5cc3cbf8-8eb0-48fd-869f-4ecfb89375c7	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	5473c370-ed7b-415d-8987-dd1ba5f07a1b	{"after": {"name": "VGA Cable", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Cable", "description": null, "min_stock_level": 0}, "before": {"name": "VGA Cable", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Cable", "description": null, "min_stock_level": 0}}	2026-12-31 09:53:26.697387+00
f866429e-3207-4ceb-913b-f50b41cc826e	bca836cd-7f08-439e-8fd0-bfadca1b0994	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	update	inventory_item	056aea8e-30dd-4a77-8c33-c126ae509a97	{"after": {"name": "Surface pro charger", "unit": "piece", "image": "changed", "notes": null, "barcode": null, "project": null, "category": "Adapter", "description": null, "min_stock_level": 0}, "before": {"name": "Surphase pro charger", "unit": "piece", "notes": null, "barcode": null, "project": null, "category": "Adapter", "description": null, "min_stock_level": 0}}	2026-12-31 09:57:16.948433+00
\.


--
-- Data for Name: inventory_barcode_numbers; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.inventory_barcode_numbers (org_id, last_number) FROM stdin;
\.


--
-- Data for Name: inventory_categories; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.inventory_categories (org_id, name, color) FROM stdin;
bca836cd-7f08-439e-8fd0-bfadca1b0994	Other	#5b6b63
bca836cd-7f08-439e-8fd0-bfadca1b0994	Hardware and tools	#5b6b63
bca836cd-7f08-439e-8fd0-bfadca1b0994	Light	#5b6b63
bca836cd-7f08-439e-8fd0-bfadca1b0994	CPU	#5b6b63
bca836cd-7f08-439e-8fd0-bfadca1b0994	SSD	#5b6b63
bca836cd-7f08-439e-8fd0-bfadca1b0994	Computer	#1d4ed8
bca836cd-7f08-439e-8fd0-bfadca1b0994	Adapter	#5b6b63
bca836cd-7f08-439e-8fd0-bfadca1b0994	DVD	#5b6b63
bca836cd-7f08-439e-8fd0-bfadca1b0994	Electrical	#15803d
bca836cd-7f08-439e-8fd0-bfadca1b0994	Laptop	#5b6b63
bca836cd-7f08-439e-8fd0-bfadca1b0994	Hard drive	#5b6b63
bca836cd-7f08-439e-8fd0-bfadca1b0994	Cable	#5b6b63
bca836cd-7f08-439e-8fd0-bfadca1b0994	Network	#5b6b63
bca836cd-7f08-439e-8fd0-bfadca1b0994	Accessories	#5b6b63
bca836cd-7f08-439e-8fd0-bfadca1b0994	Office	#5b6b63
\.


--
-- Data for Name: inventory_item_images; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.inventory_item_images (item_id, org_id, id, content_type, data, created_at, object_key) FROM stdin;
f41ec593-f3ad-4061-a235-7318b7d65238	bca836cd-7f08-439e-8fd0-bfadca1b0994	18242b0e-b088-42e1-9898-c7bbe689984b	image/jpeg	\N	2026-12-30 12:04:51.616887+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/6a3121274232ed59f15ff807f41ba544c311970b420886fc2799e2032b19a977.jpeg
4b1fd120-9798-4881-b8e6-1d5a71787574	bca836cd-7f08-439e-8fd0-bfadca1b0994	3c44322c-2bea-4659-9bc8-93fc042945a1	image/jpeg	\N	2026-12-30 12:04:51.652145+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/d57c3b7fe6f6fa7e6ab08e96ad8704797ec9a5aec4088b78c2c1e5109dab097f.jpeg
0e785fb4-e5fa-4844-a6fb-8ed23d79d99a	bca836cd-7f08-439e-8fd0-bfadca1b0994	a1e1cccc-5dd4-474c-b264-4e78d3c568d6	image/jpeg	\N	2026-12-30 12:04:51.697061+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/7b42b3669699f3b77f2ab49394948622d94c823c6224e0d3f8c5284e2251a5ba.jpeg
6ac1b9d4-b494-4b48-bd70-7faf026c7c32	bca836cd-7f08-439e-8fd0-bfadca1b0994	37da39e5-98e5-4045-bd99-d05ba102ba42	image/jpeg	\N	2026-12-30 12:04:51.792484+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/2be5bae37d7aa410bf76fe5416e627961b8e9fdb329faf19baf71ce779bd4905.jpeg
8f06335c-2a45-4afe-b996-db449420623a	bca836cd-7f08-439e-8fd0-bfadca1b0994	4d17be57-ffe1-4f4e-a9f4-c9d8573a08bb	image/jpeg	\N	2026-12-30 12:04:51.884339+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/4968c02d52f189ace496f78715cd1656641e92cdc642be07acf686e28007b2ed.jpeg
5e4d14be-efcf-480c-9af5-e520f5c97f10	bca836cd-7f08-439e-8fd0-bfadca1b0994	0e2f9857-de82-4f1e-85e5-ff609a76a91c	image/jpeg	\N	2026-12-30 12:04:52.095637+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/b105ed89c0b09c3761d8f3d012f7d068de61b1dc05604283e0cb5b35059ec6ef.jpeg
7a8158e3-4848-4e07-bcf7-756390ae07c0	bca836cd-7f08-439e-8fd0-bfadca1b0994	1b4a8a1d-3aee-446b-a582-23720cb5f621	image/jpeg	\N	2026-12-30 12:04:52.336827+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/4da80551aae1ca5c5026c610116a6e960e1eef93e502ffa7f057b5194a1a79a7.jpeg
aa255e10-fac2-41a4-908e-c07f2dbd651a	bca836cd-7f08-439e-8fd0-bfadca1b0994	be7a2e37-e86d-414a-8446-f0bec5785b7b	image/jpeg	\N	2026-12-30 12:04:52.383995+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/2e23f6d04d24f84ed146870fe7e2b815a61743c22167382a1bebd23f27b912f0.jpeg
80f83bd3-32e7-4a18-bf62-f99bb72e995e	bca836cd-7f08-439e-8fd0-bfadca1b0994	a02b68a5-71a7-4a1f-93f7-ea9cb0341ed8	image/jpeg	\N	2026-12-30 12:04:52.406834+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/50c40a3c103069521a024a122974972f493766398b809bcbde846c0678112922.jpeg
bf13580e-d2af-4fbc-a6cc-e3e5e8ce5a7e	bca836cd-7f08-439e-8fd0-bfadca1b0994	441e9844-ec67-4cbc-9c52-6c2041983227	image/jpeg	\N	2026-12-30 12:04:52.429619+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/26bea8fa9dd357381e16c8cb38aa00ab82fcd976c7777d77609706614beaf4c2.jpeg
2b241e32-7d8d-4493-a195-58f3ab9eca47	bca836cd-7f08-439e-8fd0-bfadca1b0994	eb55ddb5-43e5-412d-a1b4-ceeb75f4244e	image/jpeg	\N	2026-12-30 12:04:52.448553+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/ad2bab0c8f77d16b620187997ad596cde0ebf56bc97d40c9d67ad45c88420e88.jpeg
b8234907-f2dd-4bb8-afed-bbd759fa2a25	bca836cd-7f08-439e-8fd0-bfadca1b0994	561860e2-74fe-4e76-998a-376188a14f16	image/jpeg	\N	2026-12-30 12:04:52.470148+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/7a1ca4e50fb9ec9c44912cdf3d2142346c21fe8861b14b1f35d14012fe990465.jpeg
40563cce-512b-43f8-a18d-1f22e20595cf	bca836cd-7f08-439e-8fd0-bfadca1b0994	98877dfd-e46d-4c2e-bcdf-7cc4813c27a6	image/jpeg	\N	2026-12-30 12:04:52.490585+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/d49532b33276292098c637ce908b79a543f8968769362380fcce4600c2adeb5c.jpeg
9eabd392-017b-43ed-8cdd-ecd28e1c5e8e	bca836cd-7f08-439e-8fd0-bfadca1b0994	e7cd306f-61c4-4043-9040-f6f4ab3ca66d	image/jpeg	\N	2026-12-30 12:04:52.514206+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/4ba63355c7a149e45bda1b0aea1e8fe4cb85f085b4dac8d3ff17cc076de67a26.jpeg
9488751e-9ce8-4f13-a123-e778c1630e9d	bca836cd-7f08-439e-8fd0-bfadca1b0994	71bf4f14-7947-49a7-bd2a-cc7f5c0251be	image/jpeg	\N	2026-12-30 12:04:52.536659+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/c00cc02d1ea18c6610881a46ea641850fe72cfd6793f01d9ccb066d556c89cc2.jpeg
5e49bca1-682a-4552-a4db-487040b9d61f	bca836cd-7f08-439e-8fd0-bfadca1b0994	7017653a-b1ce-4e6b-a5f6-b8373267d548	image/jpeg	\N	2026-12-30 12:04:52.559097+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/1885f41d81afd69eedddca66b5229935a3649d19e159532cae0dfe066b2bb1b8.jpeg
9ba4de8f-3f37-4053-8016-d62a5529d084	bca836cd-7f08-439e-8fd0-bfadca1b0994	e2f1568d-e227-4b77-806a-55b5edd408f0	image/jpeg	\N	2026-12-30 12:04:52.582227+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/007d6af641fb21b0fd1891e99ca6b104828881237141d889e516c2e8415a5438.jpeg
3672e70c-e876-4bc7-8d85-1801311b98d8	bca836cd-7f08-439e-8fd0-bfadca1b0994	1f5a9d2c-888d-4b24-b5d0-d0b36e0363a3	image/jpeg	\N	2026-12-30 12:04:52.606582+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/4ba082e5159791b090ddc02aef4ef4d10b5136e8fc6f09bf93b20ecc20d4afe9.jpeg
2a9548f6-da0d-411a-b8b7-3462cd8949b5	bca836cd-7f08-439e-8fd0-bfadca1b0994	8c23036d-8641-4924-8ec9-a64a8dc87133	image/jpeg	\N	2026-12-30 12:04:52.629893+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/8c108919e554b1bb38d48df4c3b37744096a3c94eec276ad779521c4dc87b8e3.jpeg
03ba24fb-ef16-4257-845d-9cfc79c78000	bca836cd-7f08-439e-8fd0-bfadca1b0994	b9873d9c-d961-4188-9b2d-d798afc1304f	image/jpeg	\N	2026-12-30 12:04:52.66016+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/d843f9570d0c2523e8ff0c4b23aafc1d4e9eb2555ef522e94651373c83cc897e.jpeg
9d53e737-164b-4d51-b09d-e1a476321003	bca836cd-7f08-439e-8fd0-bfadca1b0994	247f983b-bc9a-409a-8d6c-d75e795e2fcc	image/jpeg	\N	2026-12-31 06:29:24.71628+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/3ea273ee7f4e5c390ccdf211810db094311f584888acda78a4a9db6787c16c1c.jpeg
37902db6-34af-4eda-b0c3-4bc9e7137f40	bca836cd-7f08-439e-8fd0-bfadca1b0994	525708b6-6294-4413-8f67-f3f15c00a106	image/jpeg	\N	2026-12-31 07:12:29.255294+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/23a3964eb7c0d3156818a6d8af048dafe1bd11b71e507ceeffb8b08324b989f9.jpeg
35036951-b878-4383-a5f2-4f5306ee6cad	bca836cd-7f08-439e-8fd0-bfadca1b0994	9d1c779c-b636-47a9-b67e-814dfb693cc3	image/jpeg	\N	2026-12-31 07:13:06.927613+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/381bdb882008bfa67113e34180b60d816b708db78de53c4967570ad3cefd69b0.jpeg
015c0aa9-7c0d-43ac-a942-749c6221d899	bca836cd-7f08-439e-8fd0-bfadca1b0994	8835f286-4125-4242-a2d4-2ffe972b094c	image/jpeg	\N	2026-12-31 07:15:20.715313+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/629b8987b82314bc47f296861de782813a2511bb9220dd01ab65361213015364.jpeg
2de83ac2-6a8e-4388-847c-c358bc229129	bca836cd-7f08-439e-8fd0-bfadca1b0994	34366392-3e4b-40de-8dbc-c2f588a579eb	image/jpeg	\N	2026-12-31 07:15:51.791372+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/8a52911436f1b99f6d5db006cfd6be07ff9517a444cc5bfe8468e9be7d34b1b9.jpeg
460f57ff-4c15-4311-9018-b016d71712c9	bca836cd-7f08-439e-8fd0-bfadca1b0994	1a128c50-f8f5-4e0a-8467-10ff3fb6373f	image/jpeg	\N	2026-12-31 07:17:37.990978+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/83f9a9a27a79fd3598bfda146ade39c23c42e61773dbeeef2fc5c8931e9fcd94.jpeg
39cbf970-428c-4105-a860-a75e1701a244	bca836cd-7f08-439e-8fd0-bfadca1b0994	fc147bd0-d978-4838-84e2-1c77e6a42524	image/jpeg	\N	2026-12-31 07:18:11.29949+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/74f06e68dce695dac090ee5ea612b5c5b65da76cf5caa9b9e5db27c224f1f9b8.jpeg
2802fde1-0732-40a9-b3ea-c2b4cd87b172	bca836cd-7f08-439e-8fd0-bfadca1b0994	3b7134f1-41c8-4a98-a9ef-ee0231f1c906	image/jpeg	\N	2026-12-31 07:21:52.606333+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/2a86a4a185e5811053c4765f70f92cfcd5fa6100cb533e6fd4ea1a95fb77e35e.jpeg
b8d7a700-0baa-4965-b17e-d2fc116e1d97	bca836cd-7f08-439e-8fd0-bfadca1b0994	a85eae09-4d83-417e-8803-2eeee8d37ff8	image/jpeg	\N	2026-12-31 07:29:08.874952+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/6015e1a725e4e82d79f8263032687db419a6d6a655c440c6b5e169aea9dde601.jpeg
e4f46626-c043-4263-a289-fd98a3c47819	bca836cd-7f08-439e-8fd0-bfadca1b0994	56442543-f8c9-453e-b0eb-e95cb99ca638	image/jpeg	\N	2026-12-31 07:29:39.883348+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/60a3faadda63a59f863b46254e621d4713eaa38f5f7cfb662ffa2d0a093fadf2.jpeg
0c49d0b9-2026-4a8f-80f9-44466cde91ed	bca836cd-7f08-439e-8fd0-bfadca1b0994	647f96c2-2ff3-40af-ac80-108923ffd09e	image/jpeg	\N	2026-12-31 07:31:30.631487+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/aa92bbfbebda601a211c839e3bb2b6a4c00fd302edd3265b8721766a25e4d792.jpeg
d76569f8-238f-4240-9741-dfe8f36ab8f1	bca836cd-7f08-439e-8fd0-bfadca1b0994	82a23b30-6e19-4af5-a059-a6d161131428	image/jpeg	\N	2026-12-31 07:33:42.320871+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/c8600942464ccbb781a0489592a90ad2172f39cd2a077761d631d7be96e98884.jpeg
d6a8af0b-dc11-454c-857e-1087804c39f3	bca836cd-7f08-439e-8fd0-bfadca1b0994	49cd6bc2-9b09-4f66-87cd-5ad844e70fdf	image/jpeg	\N	2026-12-31 07:34:24.770313+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/189f64f3d14fda0b6d5c36a3ce8a50767853de8dfd39b96276fb906b27120698.jpeg
42ecd84b-3b9b-497e-968d-140b89a90771	bca836cd-7f08-439e-8fd0-bfadca1b0994	73eb258c-e23c-491e-ad3e-b09ea68b3162	image/jpeg	\N	2026-12-31 07:37:29.04744+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/061176145a4aa89ac339553da66d2aba51e5203f22ddc6ccdb8445b41a04c5d0.jpeg
1eb5eff3-60e4-4630-a51c-d9d4bebf2c76	bca836cd-7f08-439e-8fd0-bfadca1b0994	8248e23d-bb31-4a9d-a934-26a1b0d7f5bf	image/jpeg	\N	2026-12-31 07:49:50.630761+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/6fc5fe95fda7d2ee635af62cb3af121aa6364af8250af3f2d3c9f8e13d9207a8.jpeg
eb9755f7-45ac-44d5-b029-d2c8a1620a23	bca836cd-7f08-439e-8fd0-bfadca1b0994	2c9f032a-0bb6-4499-abc1-9b333036e5e2	image/jpeg	\N	2026-12-31 07:50:19.130114+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/d0d2972e7db9da634aa6dab7b4991830558673e8080a1a577d58620a1177c08f.jpeg
15191e0a-e8f6-4d90-b731-dca322cec6ca	bca836cd-7f08-439e-8fd0-bfadca1b0994	dab809f8-712f-4591-8b94-1d15a6f13acb	image/jpeg	\N	2026-12-31 07:50:35.390252+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/807391ebd151e49b61eb92d81e385fc087f00bda44256f4c73ad07a11694ee54.jpeg
56405c96-9fef-4ea5-8fb7-d379332dfb25	bca836cd-7f08-439e-8fd0-bfadca1b0994	2ff18224-c441-4604-af0e-ed4193f351ad	image/jpeg	\N	2026-12-31 07:52:30.911845+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/36bf6d888bfc946d4697380f3b2c4d03157f729559287173ac5cc6fffaec2ecf.jpeg
36b6747a-84d8-4953-9ff2-9978a1e669ea	bca836cd-7f08-439e-8fd0-bfadca1b0994	a1cfba27-950a-4f45-b182-2570fcc594f6	image/jpeg	\N	2026-12-31 07:53:03.138412+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/4c6492496cdb2da30aa95530b0b50d48aaeec692d79cb43fc73526e2af48a71f.jpeg
fc325fb2-6609-4db3-8055-f00ff10a7741	bca836cd-7f08-439e-8fd0-bfadca1b0994	33862027-1954-4253-9d42-97be75b48e10	image/jpeg	\N	2026-12-31 08:03:08.172666+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/54047b2a93ac1d224f20142750484ccf0f6d9f5d79a0c82c4269a339a3618fca.jpeg
85903729-9b0b-49a5-a354-06d39001152e	bca836cd-7f08-439e-8fd0-bfadca1b0994	78b08fe7-3d00-400c-be3f-8656201a2f5d	image/jpeg	\N	2026-12-31 08:03:36.546795+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/b971bca0cbf9f9fc99e8b4b92d1df960efdc0fd83452075595b4957ac0ef5666.jpeg
b843cc7f-7ad5-4ff0-a4b6-fb89d1c1bfdc	bca836cd-7f08-439e-8fd0-bfadca1b0994	2deba9f4-f4ed-4521-ad8e-568543f2c8b6	image/jpeg	\N	2026-12-31 08:03:56.398698+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/acac3549b07422a2ffdbae23b6b277d615e15bd4e614ae14d6191224473245f0.jpeg
22ad7b2d-d197-48f0-89be-46281488a53b	bca836cd-7f08-439e-8fd0-bfadca1b0994	d4608298-4de5-46d3-8d52-a5da2669c560	image/jpeg	\N	2026-12-31 09:36:52.531142+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/9b5a89d34129ce7de55c61b40bdfce2026adb66844fccdc36fc239b99d597974.jpeg
6b4e84e2-e0d6-43c2-afad-d7dddc27f2f4	bca836cd-7f08-439e-8fd0-bfadca1b0994	1e9e79e0-e03b-454e-9372-0d28b47e275c	image/jpeg	\N	2026-12-31 09:38:46.099531+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/e1410c8438d656055143e50d77422ab855f655f055d08a193a263057147eeb48.jpeg
d394133e-9457-4a53-89e4-183cbb97b899	bca836cd-7f08-439e-8fd0-bfadca1b0994	78970ed8-dc9b-49df-aa23-09783733d432	image/jpeg	\N	2026-12-31 09:39:59.475506+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/83b4116934a90e0f5ac99f929cedebee3a24ea2b7d0f6da59e2458ea9ec3f44e.jpeg
5ad97e3c-f9fc-4738-8da7-e364b7814c5e	bca836cd-7f08-439e-8fd0-bfadca1b0994	1327e404-e0db-4d82-bc6d-4d7f6f3c4990	image/jpeg	\N	2026-12-31 09:45:09.895991+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/4b8f09f756dc07a5c592d7bd1efe76051e18f04402960565f6ffd281b27536bf.jpeg
d35ce987-ba9a-4886-908c-b3f87a6d0309	bca836cd-7f08-439e-8fd0-bfadca1b0994	9da293a3-6880-438d-8455-3fbf549a5011	image/jpeg	\N	2026-12-31 09:46:25.588794+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/bc95f3560232ed1a4e381a882d76b22a5e8d7570c423630ca89f2959e2fb6dda.jpeg
043f4246-2c9d-4527-b97b-35428440ce52	bca836cd-7f08-439e-8fd0-bfadca1b0994	3a472a34-8d0e-44af-b28a-7ff4a8a0f615	image/jpeg	\N	2026-12-31 09:53:05.888233+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/a751aec3e762fbf75316423756dc82cf8854b571de2cbb13fb6638a62c8c496f.jpeg
5473c370-ed7b-415d-8987-dd1ba5f07a1b	bca836cd-7f08-439e-8fd0-bfadca1b0994	ccdc0fe4-458b-4e96-9ba9-c43112276373	image/jpeg	\N	2026-12-31 09:53:26.697387+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/c51fa47c8adf692033c6484111ea774d461e403663a0da66037f85287696ebd9.jpeg
056aea8e-30dd-4a77-8c33-c126ae509a97	bca836cd-7f08-439e-8fd0-bfadca1b0994	11dd6106-720a-4b83-8f7a-2eab35b10de1	image/jpeg	\N	2026-12-31 09:57:16.948433+00	inventory/bca836cd-7f08-439e-8fd0-bfadca1b0994/3a57f20bf89d0fd26cb24779a84d3f0e5bf7b41873edbd712166c9714e17ad00.jpeg
\.


--
-- Data for Name: inventory_items; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.inventory_items (id, org_id, name, category, description, unit, opening_quantity, available_quantity, min_stock_level, storage_location, project, status, import_key, import_source, created_by, created_by_name, created_at, updated_at, barcode, notes) FROM stdin;
69ae36cb-107e-4d4a-b514-9b86dade7cec	bca836cd-7f08-439e-8fd0-bfadca1b0994	Wall Light	Light	Brown color	piece	3.000	3.000	0.000	A1	\N	ACTIVE	preview:11	{"by": "Demo Admin", "id": 11, "cat": "Light", "loc": "A1", "min": 0, "qty": 3, "sku": "", "code": "", "cost": "", "name": "Wall Light", "unit": "pie", "image": "", "notes": "", "price": "", "opening": 3, "project": "", "archived": false, "description": "Brown color"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.527362+00	2026-12-31 09:50:15.548617+00	\N	\N
42930cf9-c392-40b6-8096-ac48caa0beef	bca836cd-7f08-439e-8fd0-bfadca1b0994	INV-001\tNetwork Adapter	Network	USB 2.0 Type-C to Fast Ethernet Adapter	piece	1.000	1.000	0.000	\N	\N	ACTIVE	preview:8	{"by": "Demo Admin", "id": 8, "cat": "", "loc": "", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "INV-001\\tNetwork Adapter", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": "USB 2.0 Type-C to Fast Ethernet Adapter"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.475675+00	2026-12-31 06:51:13.334333+00	\N	\N
6c8cc7ec-440a-4056-8645-a7d7c6ac3bd7	bca836cd-7f08-439e-8fd0-bfadca1b0994	INV-002\tDisplay Cable / Adapter	Cable	Black HDMI cable or HDMI adapter	piece	1.000	1.000	0.000	\N	\N	ACTIVE	preview:9	{"by": "Demo Admin", "id": 9, "cat": "", "loc": "", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "INV-002\\tDisplay Cable / Adapter", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": "Black HDMI cable or HDMI adapter"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.492755+00	2026-12-31 06:51:13.334333+00	\N	\N
39cbf970-428c-4105-a860-a75e1701a244	bca836cd-7f08-439e-8fd0-bfadca1b0994	Fan rod	Hardware and tools	\N	piece	8.000	8.000	0.000	\N	\N	ACTIVE	preview:16	{"by": "Demo Admin", "id": 16, "cat": "", "loc": "", "min": 0, "qty": 8, "sku": "", "code": "", "cost": "", "name": "Fan rod", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 8, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.592007+00	2026-12-31 07:18:11.29949+00	\N	\N
4b1fd120-9798-4881-b8e6-1d5a71787574	bca836cd-7f08-439e-8fd0-bfadca1b0994	Switch Board	Electrical	\N	piece	2.000	2.000	0.000	A1	\N	ACTIVE	preview:19	{"by": "Demo Admin", "id": 19, "cat": "Electrical", "loc": "A1", "min": 0, "qty": 2, "sku": "", "code": "", "cost": "", "name": "Switch Board", "unit": "piece", "image": "/photos/d57c3b7fe6f6fa7e6ab08e96ad8704797ec9a5aec4088b78c2c1e5109dab097f.jpg", "notes": "", "price": "", "opening": 2, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.652145+00	2026-12-30 12:04:51.652145+00	\N	\N
0c49d0b9-2026-4a8f-80f9-44466cde91ed	bca836cd-7f08-439e-8fd0-bfadca1b0994	Extension	Electrical	\N	piece	1.000	1.000	0.000	A1	\N	ACTIVE	preview:20	{"by": "Demo Admin", "id": 20, "cat": "Electrical", "loc": "", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "Extension", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.677569+00	2026-12-31 07:31:30.704868+00	\N	\N
5910b892-3ee3-40e6-a1ae-47449101a2bb	bca836cd-7f08-439e-8fd0-bfadca1b0994	Lenovo Leptop	Laptop	\N	piece	1.000	1.000	0.000	A3	\N	ACTIVE	preview:42	{"by": "Demo Admin", "id": 42, "cat": "Laptop", "loc": "A3", "min": 0, "qty": 1, "sku": "", "code": "pf50krv2PF9XB4628218", "cost": "", "name": "Lenovo Leptop", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.061569+00	2026-12-30 12:04:52.061569+00	pf50krv2PF9XB4628218	\N
42ecd84b-3b9b-497e-968d-140b89a90771	bca836cd-7f08-439e-8fd0-bfadca1b0994	CPU	CPU	\N	piece	2.000	2.000	0.000	G1	\N	ACTIVE	preview:45	{"by": "Demo Admin", "id": 45, "cat": "CPU", "loc": "G1", "min": 0, "qty": 2, "sku": "", "code": "", "cost": "", "name": "CPU", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.129233+00	2026-12-31 07:37:29.04744+00	\N	\N
eb9755f7-45ac-44d5-b029-d2c8a1620a23	bca836cd-7f08-439e-8fd0-bfadca1b0994	Crucial	SSD	480GB	piece	1.000	1.000	0.000	A3	\N	ACTIVE	preview:37	{"by": "Demo Admin", "id": 37, "cat": "SSD", "loc": "A3", "min": 0, "qty": 1, "sku": "", "code": "SN:2003E3E36B1B MPN:CT480BX500SSD1", "cost": "", "name": "Crucial", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": "480GB"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.978145+00	2026-12-31 07:50:19.130114+00	SN:2003E3E36B1B MPN:CT480BX500SSD1	\N
15191e0a-e8f6-4d90-b731-dca322cec6ca	bca836cd-7f08-439e-8fd0-bfadca1b0994	DVD drive	DVD	\N	piece	1.000	1.000	0.000	A3	\N	ACTIVE	preview:38	{"by": "Demo Admin", "id": 38, "cat": "DVD", "loc": "A3", "min": 0, "qty": 1, "sku": "", "code": "000V676534", "cost": "", "name": "DVD drive", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.998836+00	2026-12-31 07:50:35.390252+00	000V676534	\N
56405c96-9fef-4ea5-8fb7-d379332dfb25	bca836cd-7f08-439e-8fd0-bfadca1b0994	Hard drive working	Hard drive	160GB	piece	2.000	2.000	0.000	A3	\N	ACTIVE	preview:34	{"by": "Demo Admin", "id": 34, "cat": "", "loc": "A3", "min": 0, "qty": 2, "sku": "", "code": "6MLP24APR13", "cost": "", "name": "Hard drive working", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 2, "project": "", "archived": false, "description": "160GB"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.927422+00	2026-12-31 07:52:30.911845+00	6MLP24APR13	\N
fc325fb2-6609-4db3-8055-f00ff10a7741	bca836cd-7f08-439e-8fd0-bfadca1b0994	Seagate	Hard drive	500GB	piece	1.000	1.000	0.000	A3	\N	ACTIVE	preview:35	{"by": "Demo Admin", "id": 35, "cat": "Hard drive", "loc": "A3", "min": 0, "qty": 1, "sku": "", "code": "CN0N7GG6212325710LMCA06", "cost": "", "name": "Seagate", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": "500GB"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.94506+00	2026-12-31 08:03:08.172666+00	CN0N7GG6212325710LMCA06	\N
b843cc7f-7ad5-4ff0-a4b6-fb89d1c1bfdc	bca836cd-7f08-439e-8fd0-bfadca1b0994	Seagate extension drive	Hard drive	2TB	piece	1.000	1.000	0.000	A3	\N	ACTIVE	preview:41	{"by": "Demo Admin", "id": 41, "cat": "Hard drive", "loc": "A3", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "Seagate extension drive", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": "2TB"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.04481+00	2026-12-31 08:03:56.398698+00	\N	\N
7a8158e3-4848-4e07-bcf7-756390ae07c0	bca836cd-7f08-439e-8fd0-bfadca1b0994	Circular light	Light	\N	piece	5.000	5.000	0.000	A1	\N	ACTIVE	preview:58	{"by": "Demo Admin", "id": 58, "cat": "Light", "loc": "A1", "min": 0, "qty": 5, "sku": "", "code": "", "cost": "", "name": "Circular light", "unit": "piece", "image": "/photos/4da80551aae1ca5c5026c610116a6e960e1eef93e502ffa7f057b5194a1a79a7.jpg", "notes": "", "price": "", "opening": 5, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.336827+00	2026-12-30 12:04:52.336827+00	\N	\N
80f83bd3-32e7-4a18-bf62-f99bb72e995e	bca836cd-7f08-439e-8fd0-bfadca1b0994	Black Pipe	Hardware and tools	\N	piece	1.000	1.000	0.000	A1	\N	ACTIVE	preview:61	{"by": "Demo Admin", "id": 61, "cat": "", "loc": "A1", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "Black Pipe", "unit": "piece", "image": "/photos/50c40a3c103069521a024a122974972f493766398b809bcbde846c0678112922.jpg", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.406834+00	2026-12-31 06:51:13.334333+00	\N	\N
d76569f8-238f-4240-9741-dfe8f36ab8f1	bca836cd-7f08-439e-8fd0-bfadca1b0994	Delite PC	Computer	\N	piece	1.000	1.000	0.000	H2	\N	ACTIVE	preview:57	{"by": "Demo Admin", "id": 57, "cat": "Computer", "loc": "H2", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "Delite PC", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.320209+00	2026-12-31 07:33:42.320871+00	\N	\N
d6a8af0b-dc11-454c-857e-1087804c39f3	bca836cd-7f08-439e-8fd0-bfadca1b0994	Screen Thinkcenter	Computer	\N	piece	1.000	1.000	0.000	Meeting room	\N	ACTIVE	preview:56	{"by": "Demo Admin", "id": 56, "cat": "Computer", "loc": "Meeting room", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "Screen Thinkcenter", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.303473+00	2026-12-31 07:34:24.770313+00	\N	\N
5e49bca1-682a-4552-a4db-487040b9d61f	bca836cd-7f08-439e-8fd0-bfadca1b0994	ThinkCenter	CPU	SSD 8GB Ram	piece	1.000	1.000	0.000	D1	\N	ACTIVE	preview:68	{"by": "Demo Admin", "id": 68, "cat": "CPU", "loc": "D1", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "ThinkCenter", "unit": "piece", "image": "/photos/1885f41d81afd69eedddca66b5229935a3649d19e159532cae0dfe066b2bb1b8.jpg", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": "SSD 8GB Ram"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.559097+00	2026-12-30 12:04:52.559097+00	\N	\N
9ba4de8f-3f37-4053-8016-d62a5529d084	bca836cd-7f08-439e-8fd0-bfadca1b0994	Dell	CPU	8GB RAM\n128GB SSD\n256GB HDD	piece	1.000	1.000	0.000	D1	\N	ACTIVE	preview:69	{"by": "Demo Admin", "id": 69, "cat": "CPU", "loc": "D1", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "Dell", "unit": "piece", "image": "/photos/007d6af641fb21b0fd1891e99ca6b104828881237141d889e516c2e8415a5438.jpg", "notes": "", "price": "", "opening": 0, "project": "", "archived": false, "description": "8GB RAM\\n128GB SSD\\n256GB HDD"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.582227+00	2026-12-30 12:04:52.582227+00	\N	\N
3672e70c-e876-4bc7-8d85-1801311b98d8	bca836cd-7f08-439e-8fd0-bfadca1b0994	Dell OPTIPLEX	CPU	8GB RAM\n128GB SSD	piece	1.000	1.000	0.000	D1	\N	ACTIVE	preview:70	{"by": "Demo Admin", "id": 70, "cat": "CPU", "loc": "D1", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "Dell OPTIPLEX", "unit": "piece", "image": "/photos/4ba082e5159791b090ddc02aef4ef4d10b5136e8fc6f09bf93b20ecc20d4afe9.jpg", "notes": "", "price": "", "opening": 0, "project": "", "archived": false, "description": "8GB RAM\\n128GB SSD"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.606582+00	2026-12-30 12:04:52.606582+00	\N	\N
2a9548f6-da0d-411a-b8b7-3462cd8949b5	bca836cd-7f08-439e-8fd0-bfadca1b0994	Lenovo Thinkcenter	CPU	8GB RAM\n240 SSD	piece	1.000	1.000	0.000	D1	\N	ACTIVE	preview:71	{"by": "Demo Admin", "id": 71, "cat": "CPU", "loc": "D1", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "Lenovo Thinkcenter", "unit": "piece", "image": "/photos/8c108919e554b1bb38d48df4c3b37744096a3c94eec276ad779521c4dc87b8e3.jpg", "notes": "", "price": "", "opening": 0, "project": "", "archived": false, "description": "8GB RAM\\n240 SSD"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.629893+00	2026-12-30 12:04:52.629893+00	\N	\N
03ba24fb-ef16-4257-845d-9cfc79c78000	bca836cd-7f08-439e-8fd0-bfadca1b0994	DELL ALL IN ONE	Computer	MONITOR	piece	1.000	1.000	0.000	E2	\N	ACTIVE	preview:72	{"by": "Demo Admin", "id": 72, "cat": "Computer", "loc": "E2", "min": 0, "qty": 1, "sku": "", "code": "cn06c6hw701636at00kka01", "cost": "", "name": "DELL ALL IN ONE", "unit": "piece", "image": "/photos/d843f9570d0c2523e8ff0c4b23aafc1d4e9eb2555ef522e94651373c83cc897e.jpg", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": "MONITOR"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.66016+00	2026-12-30 12:04:52.66016+00	cn06c6hw701636at00kka01	\N
9488751e-9ce8-4f13-a123-e778c1630e9d	bca836cd-7f08-439e-8fd0-bfadca1b0994	Box of things	Other	\N	piece	1.000	1.000	0.000	F1	\N	ACTIVE	preview:67	{"by": "Demo Admin", "id": 67, "cat": "", "loc": "F1", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "Box of things", "unit": "piece", "image": "/photos/c00cc02d1ea18c6610881a46ea641850fe72cfd6793f01d9ccb066d556c89cc2.jpg", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.536659+00	2026-12-31 06:51:13.334333+00	\N	\N
9d53e737-164b-4d51-b09d-e1a476321003	bca836cd-7f08-439e-8fd0-bfadca1b0994	Cable hole manager	Hardware and tools	\N	piece	5.000	5.000	0.000	G1	\N	ACTIVE	preview:53	{"by": "Demo Admin", "id": 53, "cat": "", "loc": "G1", "min": 0, "qty": 5, "sku": "", "code": "", "cost": "", "name": "Cable hole manager", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 5, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.253513+00	2026-12-31 06:51:13.334333+00	\N	\N
0e785fb4-e5fa-4844-a6fb-8ed23d79d99a	bca836cd-7f08-439e-8fd0-bfadca1b0994	AC Part	Other	\N	piece	1.000	1.000	0.000	A1	\N	ACTIVE	preview:21	{"by": "Demo Admin", "id": 21, "cat": "", "loc": "A1", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "AC Part", "unit": "piece", "image": "/photos/7b42b3669699f3b77f2ab49394948622d94c823c6224e0d3f8c5284e2251a5ba.jpg", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.697061+00	2026-12-31 06:51:13.334333+00	\N	\N
bd1b5554-7123-45c0-98d6-d09c3c5437cc	bca836cd-7f08-439e-8fd0-bfadca1b0994	Dell Laptop Adapter	Adapter	80W	piece	1.000	1.000	0.000	B3	\N	ACTIVE	preview:50	{"by": "Demo Admin", "id": 50, "cat": "", "loc": "B3", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "Dell Laptop Adapter", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": "80W"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.203292+00	2026-12-31 06:51:13.334333+00	\N	\N
85903729-9b0b-49a5-a354-06d39001152e	bca836cd-7f08-439e-8fd0-bfadca1b0994	Seagate	Hard drive	1TB	piece	0.000	1.000	1.000	A3	\N	ACTIVE	preview:36	{"by": "Demo Admin", "id": 36, "cat": "Hard drive", "loc": "A3", "min": 1, "qty": 0, "sku": "", "code": "CN02C5G4SGW0098K07ZVA00", "cost": "", "name": "Seagate", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 0, "project": "", "archived": false, "description": "1TB"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.959074+00	2026-12-31 08:03:36.546795+00	CN02C5G4SGW0098K07ZVA00	\N
6b4e84e2-e0d6-43c2-afad-d7dddc27f2f4	bca836cd-7f08-439e-8fd0-bfadca1b0994	EPBS Adapter Universal	Adapter	\N	piece	1.000	1.000	0.000	F2	\N	ACTIVE	preview:29	{"by": "Demo Admin", "id": 29, "cat": "", "loc": "F2", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "EPBS Adapter Universal", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.838689+00	2026-12-31 09:38:46.099531+00	\N	\N
f41ec593-f3ad-4061-a235-7318b7d65238	bca836cd-7f08-439e-8fd0-bfadca1b0994	Fan clamp	Hardware and tools	\N	piece	9.000	9.000	0.000	A1	\N	ACTIVE	preview:18	{"by": "Demo Admin", "id": 18, "cat": "", "loc": "A1", "min": 0, "qty": 9, "sku": "", "code": "", "cost": "", "name": "Fan clamp", "unit": "piece", "image": "/photos/6a3121274232ed59f15ff807f41ba544c311970b420886fc2799e2032b19a977.jpg", "notes": "", "price": "", "opening": 9, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.616887+00	2026-12-31 06:51:13.334333+00	\N	\N
9eabd392-017b-43ed-8cdd-ecd28e1c5e8e	bca836cd-7f08-439e-8fd0-bfadca1b0994	General Laptop	Laptop	\N	piece	4.000	4.000	0.000	A3	\N	ACTIVE	preview:66	{"by": "Demo Admin", "id": 66, "cat": "", "loc": "A3", "min": 0, "qty": 4, "sku": "", "code": "", "cost": "", "name": "General Laptop", "unit": "piece", "image": "/photos/4ba63355c7a149e45bda1b0aea1e8fe4cb85f085b4dac8d3ff17cc076de67a26.jpg", "notes": "", "price": "", "opening": 4, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.514206+00	2026-12-31 06:51:13.334333+00	\N	\N
b8234907-f2dd-4bb8-afed-bbd759fa2a25	bca836cd-7f08-439e-8fd0-bfadca1b0994	Glue	Hardware and tools	\N	piece	4.000	4.000	0.000	F1	\N	ACTIVE	preview:64	{"by": "Demo Admin", "id": 64, "cat": "", "loc": "F1", "min": 0, "qty": 4, "sku": "", "code": "", "cost": "", "name": "Glue", "unit": "piece", "image": "/photos/7a1ca4e50fb9ec9c44912cdf3d2142346c21fe8861b14b1f35d14012fe990465.jpg", "notes": "", "price": "", "opening": 4, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.470148+00	2026-12-31 06:51:13.334333+00	\N	\N
21ad943f-af1d-40db-b78e-54a7aece512c	bca836cd-7f08-439e-8fd0-bfadca1b0994	Hard drive non working	Hard drive	\N	piece	5.000	5.000	0.000	A3	\N	ACTIVE	preview:33	{"by": "Demo Admin", "id": 33, "cat": "", "loc": "A3", "min": 0, "qty": 5, "sku": "", "code": "WCAP9A940991", "cost": "", "name": "Hard drive non working", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 0, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.908864+00	2026-12-31 06:51:13.334333+00	WCAP9A940991	\N
d72b6dda-47dc-4da1-8e90-530f593f7729	bca836cd-7f08-439e-8fd0-bfadca1b0994	HP Laptop Adapter	Adapter	80W	piece	1.000	1.000	0.000	B3	\N	ACTIVE	preview:51	{"by": "Demo Admin", "id": 51, "cat": "", "loc": "B3", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "HP Laptop Adapter", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": "80W"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.220174+00	2026-12-31 06:51:13.334333+00	\N	\N
aa255e10-fac2-41a4-908e-c07f2dbd651a	bca836cd-7f08-439e-8fd0-bfadca1b0994	inline male to female cable	Cable	\N	piece	1.000	1.000	0.000	Preet's drower	\N	ACTIVE	preview:60	{"by": "Demo Admin", "id": 60, "cat": "", "loc": "Preet's drower", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "inline male to female cable", "unit": "piece", "image": "/photos/2e23f6d04d24f84ed146870fe7e2b815a61743c22167382a1bebd23f27b912f0.jpg", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.383995+00	2026-12-31 06:51:13.334333+00	\N	\N
db047c1a-fcd9-437a-b2fe-4bc766df215f	bca836cd-7f08-439e-8fd0-bfadca1b0994	INV-003\tDisplay Adapter	Adapter	VGA-port adapter / converter	piece	1.000	1.000	0.000	\N	\N	ACTIVE	preview:10	{"by": "Demo Admin", "id": 10, "cat": "Electrical", "loc": "", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "INV-003\\tDisplay Adapter", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": "VGA-port adapter / converter"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.505431+00	2026-12-31 06:51:13.334333+00	\N	\N
4736045d-1228-4821-ab42-4cbdfaa10c42	bca836cd-7f08-439e-8fd0-bfadca1b0994	LAN Cable	Cable	\N	10 Foot	1.000	1.000	0.000	\N	\N	ACTIVE	preview:22	{"by": "Demo Admin", "id": 22, "cat": "", "loc": "", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "LAN Cable", "unit": "10 Foot", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.720003+00	2026-12-31 06:51:13.334333+00	\N	\N
460f57ff-4c15-4311-9018-b016d71712c9	bca836cd-7f08-439e-8fd0-bfadca1b0994	LAN Cables	Cable	\N	piece	9.000	9.000	0.000	B3	\N	ACTIVE	preview:17	{"by": "Demo Admin", "id": 17, "cat": "", "loc": "B3", "min": 0, "qty": 9, "sku": "", "code": "", "cost": "", "name": "LAN Cables", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 4, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.600991+00	2026-12-31 07:17:37.990978+00	\N	\N
b8d7a700-0baa-4965-b17e-d2fc116e1d97	bca836cd-7f08-439e-8fd0-bfadca1b0994	Dell Laptop Adapter	Adapter	65W	piece	2.000	2.000	0.000	B3	\N	ACTIVE	preview:25	{"by": "Demo Admin", "id": 25, "cat": "", "loc": "B3", "min": 0, "qty": 2, "sku": "", "code": "", "cost": "", "name": "Dell Laptop Adapter", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": "65W"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.758761+00	2026-12-31 07:29:08.874952+00	\N	\N
e4f46626-c043-4263-a289-fd98a3c47819	bca836cd-7f08-439e-8fd0-bfadca1b0994	Dell Laptop Adapter	Adapter	90W	piece	1.000	1.000	0.000	B3	\N	ACTIVE	preview:26	{"by": "Demo Admin", "id": 26, "cat": "", "loc": "B3", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "Dell Laptop Adapter", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": "90W"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.775775+00	2026-12-31 07:29:39.883348+00	\N	\N
6ac1b9d4-b494-4b48-bd70-7faf026c7c32	bca836cd-7f08-439e-8fd0-bfadca1b0994	Keyboards	Accessories	\N	piece	8.000	8.000	0.000	F2	\N	ACTIVE	preview:27	{"by": "Demo Admin", "id": 27, "cat": "", "loc": "F2", "min": 0, "qty": 8, "sku": "", "code": "", "cost": "", "name": "Keyboards", "unit": "piece", "image": "/photos/2be5bae37d7aa410bf76fe5416e627961b8e9fdb329faf19baf71ce779bd4905.jpg", "notes": "", "price": "", "opening": 7, "project": "", "archived": false, "description": "Location:F2"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.792484+00	2026-12-31 07:32:12.866329+00	\N	\N
1eb5eff3-60e4-4630-a51c-d9d4bebf2c76	bca836cd-7f08-439e-8fd0-bfadca1b0994	Door Magnet	Hardware and tools	\N	piece	36.000	36.000	0.000	G1	\N	ACTIVE	preview:52	{"by": "Demo Admin", "id": 52, "cat": "", "loc": "G1", "min": 0, "qty": 36, "sku": "", "code": "", "cost": "", "name": "Door Magnet", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 36, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.236717+00	2026-12-31 07:49:50.630761+00	\N	\N
bf13580e-d2af-4fbc-a6cc-e3e5e8ce5a7e	bca836cd-7f08-439e-8fd0-bfadca1b0994	lights driver	Electrical	\N	piece	5.000	5.000	0.000	F1	\N	ACTIVE	preview:62	{"by": "Demo Admin", "id": 62, "cat": "", "loc": "F1", "min": 0, "qty": 5, "sku": "", "code": "", "cost": "", "name": "lights driver", "unit": "piece", "image": "/photos/26bea8fa9dd357381e16c8cb38aa00ab82fcd976c7777d77609706614beaf4c2.jpg", "notes": "", "price": "", "opening": 5, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.429619+00	2026-12-31 06:51:13.334333+00	\N	\N
4bc5df44-4b24-459b-a15e-988e433f08dd	bca836cd-7f08-439e-8fd0-bfadca1b0994	mouse box and smart plug box	Accessories	\N	piece	2.000	2.000	0.000	G2	\N	ACTIVE	\N	\N	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:59:05.726054+00	2026-12-31 06:51:13.334333+00	\N	\N
e7c6115a-9db3-4201-bbed-75af42157bae	bca836cd-7f08-439e-8fd0-bfadca1b0994	Patch Cable	Cable	\N	piece	1.000	1.000	0.000	\N	\N	ACTIVE	preview:30	{"by": "Demo Admin", "id": 30, "cat": "", "loc": "", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "Patch Cable", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.8592+00	2026-12-31 06:51:13.334333+00	\N	\N
40563cce-512b-43f8-a18d-1f22e20595cf	bca836cd-7f08-439e-8fd0-bfadca1b0994	Personal Laptop	Laptop	\N	piece	2.000	2.000	0.000	A3	\N	ACTIVE	preview:65	{"by": "Demo Admin", "id": 65, "cat": "", "loc": "A3", "min": 0, "qty": 2, "sku": "", "code": "", "cost": "", "name": "Personal Laptop", "unit": "piece", "image": "/photos/d49532b33276292098c637ce908b79a543f8968769362380fcce4600c2adeb5c.jpg", "notes": "", "price": "", "opening": 2, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.490585+00	2026-12-31 06:51:13.334333+00	\N	\N
5e4d14be-efcf-480c-9af5-e520f5c97f10	bca836cd-7f08-439e-8fd0-bfadca1b0994	Power strip	Electrical	\N	piece	1.000	1.000	0.000	B3	\N	ACTIVE	preview:44	{"by": "Demo Admin", "id": 44, "cat": "", "loc": "B3", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "Power strip", "unit": "piece", "image": "/photos/b105ed89c0b09c3761d8f3d012f7d068de61b1dc05604283e0cb5b35059ec6ef.jpg", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.095637+00	2026-12-31 06:51:13.334333+00	\N	\N
22ad7b2d-d197-48f0-89be-46281488a53b	bca836cd-7f08-439e-8fd0-bfadca1b0994	Sata -> usb  case	Accessories	\N	piece	1.000	1.000	0.000	A3	\N	ACTIVE	preview:39	{"by": "Demo Admin", "id": 39, "cat": "", "loc": "A3", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "Sata -> usb  case", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.019142+00	2026-12-31 09:36:52.531142+00	\N	\N
3df85bf1-b9ca-49ac-8757-bf2a895d1103	bca836cd-7f08-439e-8fd0-bfadca1b0994	Sercular LED	Light	\N	piece	2.000	2.000	0.000	\N	\N	ACTIVE	preview:23	{"by": "Demo Admin", "id": 23, "cat": "", "loc": "", "min": 0, "qty": 2, "sku": "", "code": "", "cost": "", "name": "Sercular LED", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 2, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.735772+00	2026-12-31 06:51:13.334333+00	\N	\N
c46e75af-875e-47cf-aeb5-16f45daf2c0e	bca836cd-7f08-439e-8fd0-bfadca1b0994	Set locks	Hardware and tools	\N	box	1.000	1.000	0.000	A1	\N	ACTIVE	preview:59	{"by": "Demo Admin", "id": 59, "cat": "", "loc": "A1", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "Set locks", "unit": "box", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.36581+00	2026-12-31 06:51:13.334333+00	\N	\N
d773a492-bf38-4cee-bbf3-5fdc2b52d87a	bca836cd-7f08-439e-8fd0-bfadca1b0994	SMD LED Downlight	Light	\N	piece	10.000	10.000	0.000	\N	\N	ACTIVE	preview:14	{"by": "Demo Admin", "id": 14, "cat": "", "loc": "", "min": 0, "qty": 10, "sku": "", "code": "", "cost": "", "name": "SMD LED Downlight", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 10, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.569162+00	2026-12-31 06:51:13.334333+00	\N	\N
88940db8-b9a8-4c66-9042-1db18cab1a9a	bca836cd-7f08-439e-8fd0-bfadca1b0994	Soldering Stand	Hardware and tools	\N	piece	1.000	1.000	0.000	white box	\N	ACTIVE	\N	\N	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:51:38.344723+00	2026-12-31 06:51:13.334333+00	\N	\N
36b6747a-84d8-4953-9ff2-9978a1e669ea	bca836cd-7f08-439e-8fd0-bfadca1b0994	Power Cables	Cable	\N	piece	37.000	37.000	0.000	B3	\N	ACTIVE	preview:12	{"by": "Demo Admin", "id": 12, "cat": "", "loc": "B3", "min": 0, "qty": 37, "sku": "", "code": "", "cost": "", "name": "Power Cables", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 27, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.54205+00	2026-12-31 07:53:03.138412+00	\N	\N
2802fde1-0732-40a9-b3ea-c2b4cd87b172	bca836cd-7f08-439e-8fd0-bfadca1b0994	square LED light	Light	\N	piece	7.000	7.000	0.000	A1	\N	ACTIVE	preview:15	{"by": "Demo Admin", "id": 15, "cat": "Electrical", "loc": "", "min": 0, "qty": 7, "sku": "", "code": "", "cost": "", "name": "square LED light", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 4, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.583899+00	2026-12-31 07:21:52.732826+00	\N	\N
d394133e-9457-4a53-89e4-183cbb97b899	bca836cd-7f08-439e-8fd0-bfadca1b0994	Mouse	Accessories	\N	piece	16.000	16.000	0.000	F2	\N	ACTIVE	preview:28	{"by": "Demo Admin", "id": 28, "cat": "", "loc": "F2", "min": 0, "qty": 16, "sku": "", "code": "", "cost": "", "name": "Mouse", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 5, "project": "", "archived": false, "description": "Location:F2"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.817941+00	2026-12-31 09:39:59.475506+00	\N	\N
5ad97e3c-f9fc-4738-8da7-e364b7814c5e	bca836cd-7f08-439e-8fd0-bfadca1b0994	Laptop cable	Cable	\N	piece	2.000	2.000	0.000	B3	\N	ACTIVE	preview:47	{"by": "Demo Admin", "id": 47, "cat": "", "loc": "B3", "min": 0, "qty": 2, "sku": "", "code": "", "cost": "", "name": "Laptop cable", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.153088+00	2026-12-31 09:45:09.895991+00	\N	\N
d35ce987-ba9a-4886-908c-b3f87a6d0309	bca836cd-7f08-439e-8fd0-bfadca1b0994	PCI gen 2 NIC card	Network	\N	piece	1.000	1.000	0.000	A3	\N	ACTIVE	preview:40	{"by": "Demo Admin", "id": 40, "cat": "", "loc": "A3", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "PCI gen 2 NIC card", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.027849+00	2026-12-31 09:46:25.588794+00	\N	\N
043f4246-2c9d-4527-b97b-35428440ce52	bca836cd-7f08-439e-8fd0-bfadca1b0994	Letter Head	Office	\N	box	1.000	1.000	0.000	F1	\N	ACTIVE	preview:31	{"by": "Demo Admin", "id": 31, "cat": "", "loc": "F2", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "Letter Head", "unit": "box", "image": "", "notes": "", "price": "", "opening": 0, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.867176+00	2026-12-31 09:53:06.001824+00	\N	\N
8f06335c-2a45-4afe-b996-db449420623a	bca836cd-7f08-439e-8fd0-bfadca1b0994	TP link	Network	\N	piece	1.000	1.000	0.000	\N	\N	ACTIVE	preview:32	{"by": "Demo Admin", "id": 32, "cat": "", "loc": "", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "TP link", "unit": "piece", "image": "/photos/4968c02d52f189ace496f78715cd1656641e92cdc642be07acf686e28007b2ed.jpg", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.884339+00	2026-12-31 06:51:13.334333+00	\N	\N
90b2463c-3843-4a37-af60-909458298d8c	bca836cd-7f08-439e-8fd0-bfadca1b0994	UPS Inverter Cable	Cable	C19	piece	1.000	1.000	0.000	\N	\N	ACTIVE	preview:24	{"by": "Demo Admin", "id": 24, "cat": "", "loc": "", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "UPS Inverter Cable", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": "C19"}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:51.750818+00	2026-12-31 06:51:13.334333+00	\N	\N
2b241e32-7d8d-4493-a195-58f3ab9eca47	bca836cd-7f08-439e-8fd0-bfadca1b0994	White box	Other	\N	piece	1.000	1.000	0.000	F1	\N	ACTIVE	preview:63	{"by": "Demo Admin", "id": 63, "cat": "", "loc": "F1", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "White box", "unit": "piece", "image": "/photos/ad2bab0c8f77d16b620187997ad596cde0ebf56bc97d40c9d67ad45c88420e88.jpg", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.448553+00	2026-12-31 06:51:13.334333+00	\N	\N
37902db6-34af-4eda-b0c3-4bc9e7137f40	bca836cd-7f08-439e-8fd0-bfadca1b0994	UPS	Electrical	\N	piece	1.000	1.000	0.000	B3	\N	ACTIVE	preview:48	{"by": "Demo Admin", "id": 48, "cat": "", "loc": "B3", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "UPS", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.17004+00	2026-12-31 07:12:29.255294+00	\N	\N
35036951-b878-4383-a5f2-4f5306ee6cad	bca836cd-7f08-439e-8fd0-bfadca1b0994	Vacume	Hardware and tools	\N	piece	2.000	2.000	0.000	B3	\N	ACTIVE	preview:49	{"by": "Demo Admin", "id": 49, "cat": "", "loc": "B3", "min": 0, "qty": 2, "sku": "", "code": "", "cost": "", "name": "Vacume", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 2, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.186577+00	2026-12-31 07:13:06.927613+00	\N	\N
015c0aa9-7c0d-43ac-a942-749c6221d899	bca836cd-7f08-439e-8fd0-bfadca1b0994	screw box	Hardware and tools	\N	box	1.000	1.000	0.000	G1	\N	ACTIVE	preview:55	{"by": "Demo Admin", "id": 55, "cat": "", "loc": "G1", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "screw box", "unit": "box", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.286632+00	2026-12-31 07:15:20.715313+00	\N	\N
2de83ac2-6a8e-4388-847c-c358bc229129	bca836cd-7f08-439e-8fd0-bfadca1b0994	Door Hinge	Hardware and tools	\N	Packet	1.000	1.000	0.000	G1	\N	ACTIVE	preview:54	{"by": "Demo Admin", "id": 54, "cat": "", "loc": "G1", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "Door Hinge", "unit": "Packet", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.270084+00	2026-12-31 07:15:51.791372+00	\N	\N
5473c370-ed7b-415d-8987-dd1ba5f07a1b	bca836cd-7f08-439e-8fd0-bfadca1b0994	VGA Cable	Cable	\N	piece	3.000	3.000	0.000	B3	\N	ACTIVE	preview:46	{"by": "Demo Admin", "id": 46, "cat": "", "loc": "B3", "min": 0, "qty": 3, "sku": "", "code": "", "cost": "", "name": "VGA Cable", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 2, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.144016+00	2026-12-31 09:53:26.697387+00	\N	\N
056aea8e-30dd-4a77-8c33-c126ae509a97	bca836cd-7f08-439e-8fd0-bfadca1b0994	Surface pro charger	Adapter	\N	piece	1.000	1.000	0.000	B3	\N	ACTIVE	preview:43	{"by": "Demo Admin", "id": 43, "cat": "", "loc": "B3", "min": 0, "qty": 1, "sku": "", "code": "", "cost": "", "name": "Surphase pro charger", "unit": "piece", "image": "", "notes": "", "price": "", "opening": 1, "project": "", "archived": false, "description": ""}	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-30 12:04:52.078661+00	2026-12-31 09:57:16.948433+00	\N	\N
\.


--
-- Data for Name: inventory_location_changes; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.inventory_location_changes (id, seq, org_id, item_id, from_location, to_location, quantity, change_date, person_responsible, reason, notes, operation_id, created_by, created_by_name, created_at) FROM stdin;
e5ccf08a-975d-4fcb-ba83-ea72c03ad05e	3	bca836cd-7f08-439e-8fd0-bfadca1b0994	2802fde1-0732-40a9-b3ea-c2b4cd87b172	\N	A1	7.000	2026-12-31	Mithil Mistry	Changed in Edit item	\N	\N	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-31 07:21:52.732826+00
a0c410da-479e-4187-8998-1f7850320a69	4	bca836cd-7f08-439e-8fd0-bfadca1b0994	0c49d0b9-2026-4a8f-80f9-44466cde91ed	\N	A1	1.000	2026-12-31	Mithil Mistry	Changed in Edit item	\N	\N	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-31 07:31:30.704868+00
67df749b-eca5-4eda-9ba2-97e55e05f742	5	bca836cd-7f08-439e-8fd0-bfadca1b0994	043f4246-2c9d-4527-b97b-35428440ce52	F2	F1	1.000	2026-12-31	Mithil Mistry	Changed in Edit item	\N	\N	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-31 09:53:06.001824+00
\.


--
-- Data for Name: inventory_movements; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.inventory_movements (id, seq, org_id, item_id, movement_type, quantity, balance_after, person_requesting, handled_by, reference, project, department, location, movement_date, reason, notes, request_id, created_by, created_by_name, created_at, operation_id) FROM stdin;
e693b306-3493-43b0-8b59-58e6664e6683	1	bca836cd-7f08-439e-8fd0-bfadca1b0994	85903729-9b0b-49a5-a354-06d39001152e	STOCK_IN	1.000	1.000	\N	Mithil Mistry	\N	\N	\N	A3	2026-12-31	\N	\N	\N	145904d2-a811-4b5b-b600-f601151d82e3	Mithil Mistry	2026-12-31 06:01:21.854429+00	bbb46a62-7538-41de-8f4a-d51a997b9591
\.


--
-- Data for Name: inventory_places; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.inventory_places (org_id, name, type, code, parent, capacity) FROM stdin;
bca836cd-7f08-439e-8fd0-bfadca1b0994	A1	Room	\N	\N	\N
bca836cd-7f08-439e-8fd0-bfadca1b0994	F2	Room	\N	\N	\N
bca836cd-7f08-439e-8fd0-bfadca1b0994	F1	Room	\N	\N	\N
bca836cd-7f08-439e-8fd0-bfadca1b0994	A3	Room	\N	\N	\N
bca836cd-7f08-439e-8fd0-bfadca1b0994	B3	Room	\N	\N	\N
bca836cd-7f08-439e-8fd0-bfadca1b0994	G1	Room	\N	\N	\N
bca836cd-7f08-439e-8fd0-bfadca1b0994	B1	Room	\N	\N	\N
bca836cd-7f08-439e-8fd0-bfadca1b0994	Meeting room	Room	\N	\N	\N
bca836cd-7f08-439e-8fd0-bfadca1b0994	H2	Room	\N	\N	\N
bca836cd-7f08-439e-8fd0-bfadca1b0994	Preet's drower	Room	\N	\N	\N
bca836cd-7f08-439e-8fd0-bfadca1b0994	D1	Room	\N	\N	\N
bca836cd-7f08-439e-8fd0-bfadca1b0994	E2	Room	\N	\N	\N
\.


--
-- Data for Name: inventory_requests; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.inventory_requests (id, org_id, item_id, requested_by, requested_by_name, person_requesting, requested_quantity, approved_quantity, issued_quantity, returned_quantity, project, department, location, required_date, reason, notes, status, approved_by, approved_by_name, approved_at, approval_notes, issued_at, created_at, updated_at, issue_type) FROM stdin;
\.


--
-- Data for Name: inventory_stock_counts; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.inventory_stock_counts (id, org_id, checked, differences, counted_by, created_at) FROM stdin;
\.


--
-- Data for Name: schema_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.schema_migrations (name, applied_at) FROM stdin;
001_inventory_management.sql	2026-12-30 11:46:47.142221+00
002_inventory_barcodes.sql	2026-12-30 11:46:47.27214+00
003_inventory_item_images.sql	2026-12-30 11:46:47.340291+00
004_inventory_office_use.sql	2026-12-30 11:46:47.391635+00
005_inventory_barcode_numbers.sql	2026-12-30 11:46:47.505221+00
006_inventory_permanent_issue.sql	2026-12-30 11:46:47.580027+00
007_inventory_photo_storage.sql	2026-12-30 11:46:47.681986+00
008_inventory_register.sql	2026-12-30 12:28:18.061721+00
009_inventory_permanent_delete.sql	2026-12-31 06:45:06.06067+00
\.


--
-- Name: inventory_location_changes_seq_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.inventory_location_changes_seq_seq', 5, true);


--
-- Name: inventory_movements_seq_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.inventory_movements_seq_seq', 4, true);


--
-- Name: preview_state_version_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.preview_state_version_seq', 25, true);


--
-- Name: inventory_audit_logs inventory_audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_audit_logs
    ADD CONSTRAINT inventory_audit_logs_pkey PRIMARY KEY (id);


--
-- Name: inventory_barcode_numbers inventory_barcode_numbers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_barcode_numbers
    ADD CONSTRAINT inventory_barcode_numbers_pkey PRIMARY KEY (org_id);


--
-- Name: inventory_categories inventory_categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_categories
    ADD CONSTRAINT inventory_categories_pkey PRIMARY KEY (org_id, name);


--
-- Name: inventory_item_images inventory_item_images_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_item_images
    ADD CONSTRAINT inventory_item_images_pkey PRIMARY KEY (item_id);


--
-- Name: inventory_items inventory_items_org_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_items
    ADD CONSTRAINT inventory_items_org_id_id_key UNIQUE (org_id, id);


--
-- Name: inventory_items inventory_items_org_id_import_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_items
    ADD CONSTRAINT inventory_items_org_id_import_key_key UNIQUE (org_id, import_key);


--
-- Name: inventory_items inventory_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_items
    ADD CONSTRAINT inventory_items_pkey PRIMARY KEY (id);


--
-- Name: inventory_location_changes inventory_location_changes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_location_changes
    ADD CONSTRAINT inventory_location_changes_pkey PRIMARY KEY (id);


--
-- Name: inventory_movements inventory_movements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_pkey PRIMARY KEY (id);


--
-- Name: inventory_places inventory_places_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_places
    ADD CONSTRAINT inventory_places_pkey PRIMARY KEY (org_id, name);


--
-- Name: inventory_requests inventory_requests_org_id_item_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_requests
    ADD CONSTRAINT inventory_requests_org_id_item_id_id_key UNIQUE (org_id, item_id, id);


--
-- Name: inventory_requests inventory_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_requests
    ADD CONSTRAINT inventory_requests_pkey PRIMARY KEY (id);


--
-- Name: inventory_stock_counts inventory_stock_counts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_stock_counts
    ADD CONSTRAINT inventory_stock_counts_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (name);


--
-- Name: idx_inventory_audit_logs_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_audit_logs_org ON public.inventory_audit_logs USING btree (org_id, created_at DESC);


--
-- Name: idx_inventory_items_org_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_items_org_name ON public.inventory_items USING btree (org_id, lower(name));


--
-- Name: idx_inventory_location_changes_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_location_changes_item ON public.inventory_location_changes USING btree (org_id, item_id, seq DESC);


--
-- Name: idx_inventory_movements_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_movements_item ON public.inventory_movements USING btree (org_id, item_id, seq DESC);


--
-- Name: idx_inventory_movements_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_movements_org ON public.inventory_movements USING btree (org_id, seq DESC);


--
-- Name: idx_inventory_movements_request; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_movements_request ON public.inventory_movements USING btree (request_id);


--
-- Name: idx_inventory_requests_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_requests_item ON public.inventory_requests USING btree (org_id, item_id);


--
-- Name: idx_inventory_requests_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_requests_org ON public.inventory_requests USING btree (org_id, status, created_at DESC);


--
-- Name: inventory_items_org_barcode_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX inventory_items_org_barcode_key ON public.inventory_items USING btree (org_id, barcode) WHERE (barcode IS NOT NULL);


--
-- Name: inventory_location_changes_operation_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX inventory_location_changes_operation_key ON public.inventory_location_changes USING btree (org_id, operation_id) WHERE (operation_id IS NOT NULL);


--
-- Name: inventory_movements_operation_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX inventory_movements_operation_key ON public.inventory_movements USING btree (org_id, operation_id) WHERE (operation_id IS NOT NULL);


--
-- Name: inventory_audit_logs inventory_audit_logs_permanent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER inventory_audit_logs_permanent BEFORE DELETE OR UPDATE ON public.inventory_audit_logs FOR EACH ROW EXECUTE FUNCTION public.inventory_history_is_permanent();


--
-- Name: inventory_items inventory_item_before_insert; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER inventory_item_before_insert BEFORE INSERT ON public.inventory_items FOR EACH ROW EXECUTE FUNCTION public.inventory_item_before_insert();


--
-- Name: inventory_items inventory_item_before_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER inventory_item_before_update BEFORE UPDATE ON public.inventory_items FOR EACH ROW EXECUTE FUNCTION public.inventory_item_before_update();


--
-- Name: inventory_location_changes inventory_location_change_before_insert; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER inventory_location_change_before_insert BEFORE INSERT ON public.inventory_location_changes FOR EACH ROW EXECUTE FUNCTION public.inventory_location_change_before_insert();


--
-- Name: inventory_location_changes inventory_location_changes_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER inventory_location_changes_no_truncate BEFORE TRUNCATE ON public.inventory_location_changes FOR EACH STATEMENT EXECUTE FUNCTION public.inventory_history_is_permanent();


--
-- Name: inventory_location_changes inventory_location_changes_permanent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER inventory_location_changes_permanent BEFORE DELETE OR UPDATE ON public.inventory_location_changes FOR EACH ROW EXECUTE FUNCTION public.inventory_history_is_permanent();


--
-- Name: inventory_movements inventory_movement_before_insert; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER inventory_movement_before_insert BEFORE INSERT ON public.inventory_movements FOR EACH ROW EXECUTE FUNCTION public.inventory_movement_before_insert();


--
-- Name: inventory_movements inventory_movements_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER inventory_movements_no_truncate BEFORE TRUNCATE ON public.inventory_movements FOR EACH STATEMENT EXECUTE FUNCTION public.inventory_history_is_permanent();


--
-- Name: inventory_movements inventory_movements_permanent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER inventory_movements_permanent BEFORE DELETE OR UPDATE ON public.inventory_movements FOR EACH ROW EXECUTE FUNCTION public.inventory_history_is_permanent();


--
-- Name: inventory_requests inventory_request_before_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER inventory_request_before_update BEFORE UPDATE ON public.inventory_requests FOR EACH ROW EXECUTE FUNCTION public.inventory_request_before_update();


--
-- Name: inventory_item_images inventory_item_images_org_id_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_item_images
    ADD CONSTRAINT inventory_item_images_org_id_item_id_fkey FOREIGN KEY (org_id, item_id) REFERENCES public.inventory_items(org_id, id) ON DELETE CASCADE;


--
-- Name: inventory_location_changes inventory_location_changes_org_id_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_location_changes
    ADD CONSTRAINT inventory_location_changes_org_id_item_id_fkey FOREIGN KEY (org_id, item_id) REFERENCES public.inventory_items(org_id, id) ON DELETE RESTRICT;


--
-- Name: inventory_movements inventory_movements_org_id_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_org_id_item_id_fkey FOREIGN KEY (org_id, item_id) REFERENCES public.inventory_items(org_id, id) ON DELETE RESTRICT;


--
-- Name: inventory_movements inventory_movements_org_id_item_id_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_org_id_item_id_request_id_fkey FOREIGN KEY (org_id, item_id, request_id) REFERENCES public.inventory_requests(org_id, item_id, id) ON DELETE RESTRICT;


--
-- Name: inventory_requests inventory_requests_org_id_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_requests
    ADD CONSTRAINT inventory_requests_org_id_item_id_fkey FOREIGN KEY (org_id, item_id) REFERENCES public.inventory_items(org_id, id) ON DELETE RESTRICT;


--
-- PostgreSQL database dump complete
--

\unrestrict 6949H2ex6ToPjih3IAqQSKJBA1tj0he8ha3aNn0RKGGgExkdo3FJHkXQD8Q2Y3c


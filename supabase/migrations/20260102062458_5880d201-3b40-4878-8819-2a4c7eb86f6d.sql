-- Create enums for roles and modes
CREATE TYPE public.app_role AS ENUM ('platform_master_admin', 'org_admin', 'inventory_manager', 'staff', 'viewer');
CREATE TYPE public.org_mode AS ENUM ('HOUSEHOLD', 'WORKSHOP', 'BOTH');
CREATE TYPE public.location_type AS ENUM ('WAREHOUSE', 'ROOM', 'AISLE', 'RACK', 'SHELF', 'BIN', 'CUPBOARD', 'DRAWER');
CREATE TYPE public.tx_type AS ENUM ('CHECK_IN', 'CHECK_OUT', 'TRANSFER', 'ADJUSTMENT', 'RETURN_IN', 'RETURN_OUT', 'RESERVE', 'UNRESERVE');

-- Organizations table
CREATE TABLE public.organizations (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  logo_url TEXT,
  mode public.org_mode NOT NULL DEFAULT 'HOUSEHOLD',
  settings JSONB DEFAULT '{}',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Profiles table (linked to auth.users)
CREATE TABLE public.profiles (
  id UUID NOT NULL PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  full_name TEXT,
  avatar_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- User roles table (separate from profiles for security)
CREATE TABLE public.user_roles (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL DEFAULT 'viewer',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(user_id, role)
);

-- Organization members (many-to-many with roles per org)
CREATE TABLE public.org_members (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL DEFAULT 'staff',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'suspended')),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(org_id, user_id)
);

-- Categories
CREATE TABLE public.categories (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT DEFAULT '#3B82F6',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Locations (hierarchical)
CREATE TABLE public.locations (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES public.locations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type public.location_type NOT NULL,
  code TEXT,
  barcode_value TEXT,
  capacity INTEGER,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Products
CREATE TABLE public.products (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sku TEXT,
  barcode_value TEXT,
  barcode_type TEXT DEFAULT 'CODE128',
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  unit TEXT DEFAULT 'pcs',
  cost_price DECIMAL(10,2) DEFAULT 0,
  selling_price DECIMAL(10,2) DEFAULT 0,
  tax_percent DECIMAL(5,2) DEFAULT 0,
  reorder_level INTEGER DEFAULT 0,
  track_stock BOOLEAN DEFAULT true,
  default_location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Product images
CREATE TABLE public.product_images (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  is_primary BOOLEAN DEFAULT false,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Stock ledger (immutable transaction log)
CREATE TABLE public.stock_ledger (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  tx_type public.tx_type NOT NULL,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  qty INTEGER NOT NULL,
  from_location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  to_location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  reference_type TEXT,
  reference_id UUID,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Stock current (aggregated totals per product)
CREATE TABLE public.stock_current (
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  total_qty INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, product_id)
);

-- Stock by location
CREATE TABLE public.stock_by_location (
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  location_id UUID NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  qty INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, product_id, location_id)
);

-- Suppliers
CREATE TABLE public.suppliers (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  contact_info JSONB DEFAULT '{}',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Customers/Departments
CREATE TABLE public.customers (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  contact_info JSONB DEFAULT '{}',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Stock audits
CREATE TABLE public.stock_audits (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed')),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  completed_at TIMESTAMP WITH TIME ZONE
);

-- Stock audit items
CREATE TABLE public.stock_audit_items (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  audit_id UUID NOT NULL REFERENCES public.stock_audits(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  expected_qty INTEGER NOT NULL DEFAULT 0,
  counted_qty INTEGER,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Audit logs
CREATE TABLE public.audit_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id UUID,
  meta JSONB DEFAULT '{}',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create indexes for performance
CREATE INDEX idx_org_members_user ON public.org_members(user_id);
CREATE INDEX idx_org_members_org ON public.org_members(org_id);
CREATE INDEX idx_products_org ON public.products(org_id);
CREATE INDEX idx_products_sku ON public.products(org_id, sku);
CREATE INDEX idx_products_barcode ON public.products(org_id, barcode_value);
CREATE INDEX idx_locations_org ON public.locations(org_id);
CREATE INDEX idx_locations_parent ON public.locations(parent_id);
CREATE INDEX idx_stock_ledger_org ON public.stock_ledger(org_id);
CREATE INDEX idx_stock_ledger_product ON public.stock_ledger(product_id);
CREATE INDEX idx_stock_ledger_date ON public.stock_ledger(org_id, created_at DESC);
CREATE INDEX idx_categories_org ON public.categories(org_id);

-- Enable RLS on all tables
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_current ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_by_location ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_audits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_audit_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Security definer function to check org membership
CREATE OR REPLACE FUNCTION public.is_org_member(_user_id UUID, _org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.org_members
    WHERE user_id = _user_id AND org_id = _org_id AND status = 'active'
  )
$$;

-- Security definer function to check org role
CREATE OR REPLACE FUNCTION public.has_org_role(_user_id UUID, _org_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.org_members
    WHERE user_id = _user_id AND org_id = _org_id AND role = _role AND status = 'active'
  )
$$;

-- Function to get user's organizations
CREATE OR REPLACE FUNCTION public.get_user_org_ids(_user_id UUID)
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT org_id FROM public.org_members
  WHERE user_id = _user_id AND status = 'active'
$$;

-- RLS Policies for profiles
CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = id);

CREATE POLICY "Users can insert own profile" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

-- RLS Policies for user_roles (only platform admins can manage)
CREATE POLICY "Users can view own roles" ON public.user_roles
  FOR SELECT USING (auth.uid() = user_id);

-- RLS Policies for organizations
CREATE POLICY "Users can view their organizations" ON public.organizations
  FOR SELECT USING (id IN (SELECT public.get_user_org_ids(auth.uid())));

CREATE POLICY "Org admins can update their organizations" ON public.organizations
  FOR UPDATE USING (public.has_org_role(auth.uid(), id, 'org_admin'));

CREATE POLICY "Authenticated users can create organizations" ON public.organizations
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- RLS Policies for org_members
CREATE POLICY "Users can view org members of their orgs" ON public.org_members
  FOR SELECT USING (org_id IN (SELECT public.get_user_org_ids(auth.uid())));

CREATE POLICY "Org admins can manage members" ON public.org_members
  FOR ALL USING (public.has_org_role(auth.uid(), org_id, 'org_admin'));

-- RLS Policies for categories
CREATE POLICY "Users can view categories of their orgs" ON public.categories
  FOR SELECT USING (org_id IN (SELECT public.get_user_org_ids(auth.uid())));

CREATE POLICY "Managers can manage categories" ON public.categories
  FOR ALL USING (public.is_org_member(auth.uid(), org_id));

-- RLS Policies for locations
CREATE POLICY "Users can view locations of their orgs" ON public.locations
  FOR SELECT USING (org_id IN (SELECT public.get_user_org_ids(auth.uid())));

CREATE POLICY "Members can manage locations" ON public.locations
  FOR ALL USING (public.is_org_member(auth.uid(), org_id));

-- RLS Policies for products
CREATE POLICY "Users can view products of their orgs" ON public.products
  FOR SELECT USING (org_id IN (SELECT public.get_user_org_ids(auth.uid())));

CREATE POLICY "Members can manage products" ON public.products
  FOR ALL USING (public.is_org_member(auth.uid(), org_id));

-- RLS Policies for product_images
CREATE POLICY "Users can view product images of their orgs" ON public.product_images
  FOR SELECT USING (org_id IN (SELECT public.get_user_org_ids(auth.uid())));

CREATE POLICY "Members can manage product images" ON public.product_images
  FOR ALL USING (public.is_org_member(auth.uid(), org_id));

-- RLS Policies for stock_ledger
CREATE POLICY "Users can view stock ledger of their orgs" ON public.stock_ledger
  FOR SELECT USING (org_id IN (SELECT public.get_user_org_ids(auth.uid())));

CREATE POLICY "Members can insert stock transactions" ON public.stock_ledger
  FOR INSERT WITH CHECK (public.is_org_member(auth.uid(), org_id));

-- RLS Policies for stock_current
CREATE POLICY "Users can view stock current of their orgs" ON public.stock_current
  FOR SELECT USING (org_id IN (SELECT public.get_user_org_ids(auth.uid())));

CREATE POLICY "Members can manage stock current" ON public.stock_current
  FOR ALL USING (public.is_org_member(auth.uid(), org_id));

-- RLS Policies for stock_by_location
CREATE POLICY "Users can view stock by location of their orgs" ON public.stock_by_location
  FOR SELECT USING (org_id IN (SELECT public.get_user_org_ids(auth.uid())));

CREATE POLICY "Members can manage stock by location" ON public.stock_by_location
  FOR ALL USING (public.is_org_member(auth.uid(), org_id));

-- RLS Policies for suppliers
CREATE POLICY "Users can view suppliers of their orgs" ON public.suppliers
  FOR SELECT USING (org_id IN (SELECT public.get_user_org_ids(auth.uid())));

CREATE POLICY "Members can manage suppliers" ON public.suppliers
  FOR ALL USING (public.is_org_member(auth.uid(), org_id));

-- RLS Policies for customers
CREATE POLICY "Users can view customers of their orgs" ON public.customers
  FOR SELECT USING (org_id IN (SELECT public.get_user_org_ids(auth.uid())));

CREATE POLICY "Members can manage customers" ON public.customers
  FOR ALL USING (public.is_org_member(auth.uid(), org_id));

-- RLS Policies for stock_audits
CREATE POLICY "Users can view audits of their orgs" ON public.stock_audits
  FOR SELECT USING (org_id IN (SELECT public.get_user_org_ids(auth.uid())));

CREATE POLICY "Members can manage audits" ON public.stock_audits
  FOR ALL USING (public.is_org_member(auth.uid(), org_id));

-- RLS Policies for stock_audit_items
CREATE POLICY "Users can view audit items of their orgs" ON public.stock_audit_items
  FOR SELECT USING (org_id IN (SELECT public.get_user_org_ids(auth.uid())));

CREATE POLICY "Members can manage audit items" ON public.stock_audit_items
  FOR ALL USING (public.is_org_member(auth.uid(), org_id));

-- RLS Policies for audit_logs
CREATE POLICY "Users can view audit logs of their orgs" ON public.audit_logs
  FOR SELECT USING (org_id IN (SELECT public.get_user_org_ids(auth.uid())));

CREATE POLICY "Members can insert audit logs" ON public.audit_logs
  FOR INSERT WITH CHECK (public.is_org_member(auth.uid(), org_id));

-- Trigger to create profile on user signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, NEW.email, NEW.raw_user_meta_data ->> 'full_name');
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Trigger to update timestamps
CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER update_organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_org_members_updated_at
  BEFORE UPDATE ON public.org_members
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_locations_updated_at
  BEFORE UPDATE ON public.locations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
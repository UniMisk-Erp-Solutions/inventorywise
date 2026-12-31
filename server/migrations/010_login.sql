-- The application's own login. It replaces the hosted login: users, the organisations
-- they belong to, their sessions, and one-time links for choosing a password.
CREATE TABLE public.app_organizations (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL CHECK (btrim(name) <> ''),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.app_users (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL CHECK (email = lower(btrim(email)) AND email <> ''),
  full_name TEXT NOT NULL CHECK (btrim(full_name) <> ''),
  password_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (email)
);

CREATE TABLE public.app_members (
  org_id UUID NOT NULL REFERENCES public.app_organizations (id),
  user_id UUID NOT NULL REFERENCES public.app_users (id),
  role TEXT NOT NULL CHECK (role IN ('org_admin', 'inventory_manager', 'staff', 'viewer')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'removed')),
  PRIMARY KEY (org_id, user_id)
);

-- Only hashes of the tokens are stored.
CREATE TABLE public.app_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.app_users (id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE public.app_password_links (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.app_users (id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

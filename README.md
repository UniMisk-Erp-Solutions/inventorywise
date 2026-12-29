# StockNest Pro

LOVABLE MASTER PROMPT — INVENTORY + HOUSEHOLD + WORKSHOP + SAAS (WHITE UI) + IMAGES + LOCATIONS + CHECK-IN/OUT + BARCODE SCAN + BARCODE GENERATION + LABEL PRINTING

You are building a production-ready multi-tenant SaaS web app called “StockNest” (name can be changed) with a clean WHITE minimalist UI. The app must work for:
1) Household day-to-day inventory (rooms, cupboards, pantry, drawers)
2) Workshop/business inventory (warehouse/bin tracking, check-in/check-out, transfers, audits)
And it must be SaaS-ready with Master Admin + Organization-wise data separation.

IMPORTANT PLATFORM CONSTRAINTS:
- Use Supabase for Auth + Postgres DB.
- Use Supabase Storage for images and generated label PDFs.
- Use Supabase Edge Functions (TypeScript/Deno) for server logic (barcode generation, PDF labels, transactional stock writes).
- Frontend: React + Vite.
- No Firebase.
- White/dark theme options 

CORE ARCHITECTURE REQUIREMENTS:
- Multi-tenant: every org has isolated data via org_id on all tables.
- Users can belong to multiple organizations and switch org from a top-left org switcher.
- Master Admin (platform owner) can view/manage all orgs, plans, and usage.

UI/UX REQUIREMENTS (WHITE THEME):
- Background: pure white; use very light gray separators and subtle shadows.
- Typography: Inter or system font; clean and spacious.
- Sidebar navigation + top bar with global search + notifications + profile menu.
- Tables have sticky headers, pagination, filters.
- Product thumbnails appear in lists (40–56px).
- Use friendly labels in Household mode (e.g., “Use item” instead of “Check-out”), while Workshop mode shows inventory terms.

MODES (PER ORGANIZATION):
Organizations have a “mode” setting: HOUSEHOLD, WORKSHOP, BOTH.
- HOUSEHOLD mode uses: Rooms/Storage Spots, simple add/use, grocery/pantry vibes.
- WORKSHOP mode uses: Warehouses/Locations hierarchy, ledger-based inventory, transfers, audits, suppliers/customers.
- BOTH enables all features with friendly default home dashboard.

FEATURES TO IMPLEMENT (FULL PRODUCT, NOT MVP):
1) AUTH + ROLES:
- Supabase auth with email/password.
- Roles: platform_master_admin, org_admin, inventory_manager, staff, viewer.
- Permission gating on UI and server actions.

2) MASTER ADMIN (PLATFORM):
- Master Admin dashboard:
  - list organizations, status, plan, usage
  - ability to create/suspend orgs
  - manage plans/limits (feature flags)
  - view global audit logs
  - “impersonate org” for support (optional)

3) ORGANIZATIONS:
- Create org (name, logo, mode).
- Invite members (email invite) + role.
- Org switcher (user can belong to multiple orgs).

4) PRODUCTS + IMAGES:
- Product fields:
  - name, sku, barcode_value, barcode_type, category, brand, unit
  - cost_price, selling_price, tax_percent
  - reorder_level, track_stock (true/false)
  - default_location_id (optional)
- Image gallery:
  - upload multiple images, set primary image
  - store images in Supabase Storage
  - show thumbnails in product list and checkout/check-in screens

5) LOCATIONS (WHERE IT’S STORED):
- Single locations table with parent-child hierarchy:
  - types: WAREHOUSE, AISLE, RACK, SHELF, BIN, ROOM, CUPBOARD, DRAWER (support both home/workshop)
- Location tree UI (expand/collapse)
- Each location can have a printable barcode label and optional capacity info.
- Scan location first, then scan items → items auto assigned to that location.

6) INVENTORY ENGINE (LEDGER + CURRENT + BY LOCATION):
- Must be ledger-based and transactional:
  - stock_ledger = source of truth (immutable events)
  - stock_current = total per product per org
  - stock_by_location = qty per product per location per org
- Transaction types:
  - CHECK_IN, CHECK_OUT, TRANSFER, ADJUSTMENT, RETURN_IN, RETURN_OUT, RESERVE, UNRESERVE
- Enforce constraints:
  - prevent negative stock unless admin override (config)
  - all writes must be done via edge functions to ensure correctness and concurrency safety

7) CHECK-IN / CHECK-OUT FLOWS:
- Check-in screen:
  - scan barcode OR search product
  - add quantity
  - choose destination location/bin (or scan location label)
  - optional: supplier / invoice image
  - save creates ledger entries + updates summaries
- Check-out screen:
  - scan items to cart
  - show product image + stock availability by location
  - pick from which location to take qty
  - optional: customer/department/project
  - status workflow: Draft → Submitted → Approved (optional) → Completed
  - save creates ledger entries + updates summaries
- Transfers:
  - scan from-location, scan items, choose to-location, confirm
  - support “in-transit” status if transferring between warehouses

8) AUDITS / CYCLE COUNTS:
- Choose location, list expected items, enter counted qty
- Differences generate ADJUSTMENT entries
- Optional approval workflow

9) REPORTS + EXPORTS:
- Stock summary by product
- Stock summary by location
- Ledger report with filters (product/date/type/user)
- Low stock report
- Purchases/sales report
- Export CSV

10) BARCODE SCANNING (BOTH DESKTOP + MOBILE):
- Desktop: support USB scanner (keyboard wedge) via a dedicated “Scan Input” field and Enter-to-search.
- Mobile/PWA: include camera scan button that reads barcodes via web barcode scanning API/library.
- After scan:
  - if scan matches location barcode → set active location context
  - if scan matches product barcode → add to cart/check-in list

11) BARCODE GENERATION + LABEL PRINTING:
- Allow generating internal barcodes when product has none:
  - Use CODE_128 as default
  - Optional QR code
- Maintain barcodes registry table to avoid collisions.
- Provide “Label Center”:
  - print single label
  - batch print labels for selected products
  - print location labels (bins/rooms)
- Generate high-quality PDF labels server-side via Edge Function.
- Support label templates:
  - Small (50x25), Medium (70x30), Large (100x50)
  - A4 sheet layout for normal printers
- Store generated PDFs in Supabase Storage and provide download link.

TECHNICAL IMPLEMENTATION REQUIREMENTS (VERY IMPORTANT):
- Use Supabase RLS to enforce org_id isolation:
  - user can only access rows for orgs they belong to via org_members table
- All inventory write operations must go through Edge Functions:
  - create_stock_transaction (check-in/out/transfer/adjustment)
  - update stock_current and stock_by_location atomically in a DB transaction
- Add audit_logs for all critical actions (product create/edit, stock tx, role changes).
- Add indexes for speed on org_id + sku/barcode_value, and ledger date.

DATABASE TABLES (MINIMUM):
- organizations(id, name, logo_url, mode, created_at)
- org_members(org_id, user_id, role, status)
- products(id, org_id, name, sku, barcode_value, barcode_type, category_id, unit, cost_price, selling_price, tax_percent, reorder_level, track_stock, default_location_id, created_at)
- product_images(id, org_id, product_id, url, is_primary, sort_order)
- categories(id, org_id, name)
- locations(id, org_id, name, type, parent_id, code, barcode_value, created_at)
- barcodes(id, org_id, value, type, entity_type, entity_id, created_at)
- stock_ledger(id, org_id, tx_type, product_id, qty, from_location_id, to_location_id, reference_type, reference_id, notes, created_by, created_at)
- stock_current(org_id, product_id, total_qty)
- stock_by_location(org_id, product_id, location_id, qty)
- suppliers(id, org_id, name, contact_json)
- customers(id, org_id, name, contact_json)
- purchases(id, org_id, supplier_id, status, invoice_no, invoice_image_url, created_at)
- purchase_items(id, org_id, purchase_id, product_id, qty, cost, location_id)
- sales(id, org_id, customer_id, status, invoice_no, created_at)
- sale_items(id, org_id, sale_id, product_id, qty, price, from_location_id)
- stock_audits(id, org_id, location_id, status, created_by, created_at)
- stock_audit_items(id, org_id, audit_id, product_id, expected_qty, counted_qty)
- audit_logs(id, org_id, user_id, action, entity, entity_id, meta_json, created_at)
- plans(id, name, limits_json, price)
- subscriptions(org_id, plan_id, status, start_at, end_at)
- usage_metrics(org_id, month, users_count, products_count, storage_mb, tx_count)

PAGES / ROUTES TO BUILD:
- /auth/login, /auth/signup
- /app (org switcher)
- Dashboard
- Products (list, add/edit, detail with gallery + stock by location)
- Categories
- Locations (tree view + label printing)
- Check-in (scan mode + manual add)
- Check-out (scan mode + cart + location pick)
- Transfers
- Audits
- Reports
- Settings (org members, roles, org mode)
- Label Center (products + locations)
- Master Admin portal (/platform) with org management

DELIVERABLES:
1) Generate the full React project structure with reusable components:
   - SidebarLayout, DataTable, ImageUploader, BarcodeScannerModal, LabelTemplatePicker
2) Generate Supabase SQL migrations for all tables + indexes.
3) Add Supabase RLS policies for org isolation + role-based rules.
4) Create Edge Functions:
   - createStockTransaction (atomic)
   - generateBarcode (ensure unique per org)
   - generateLabelPDF (products + locations, A4 templates)
5) Implement scanning:
   - Desktop scan input with autofocus + enter handling
   - Mobile camera scanning button
6) Implement white theme design system + consistent components.
7) Ensure everything is multi-tenant and production-ready.

BUILD ORDER (FOLLOW STRICTLY):
- Setup auth + org switcher + RLS
- Products + images
- Locations tree + location barcodes
- Inventory ledger + stock_current + stock_by_location (edge function only)
- Check-in/out screens with scan flows
- Barcode generation + label center + PDF printing
- Transfers + audits
- Reports
- Master admin + subscription scaffolding

Now implement this complete app end-to-end. Do not leave placeholders. Whenever you need a design decision, choose the most practical production-ready approach that keeps UX simple for household users but powerful for workshop users.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/6016644b-aa26-4323-a877-d707b215c958).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Inventory management (Stock Register)

Records physical stock (panels, laminates, cables, equipment and so on): what exists, where it is, who asked for it, and every change to it. Stock is never overwritten; each change is a permanent movement record.

### How it fits together

| Part | Where |
|---|---|
| Screens | `src/pages/inventory`, `src/components/inventory`, `src/hooks/useInventory.ts`, `src/lib/inventoryApi.ts` |
| Node.js API | `server/src` (Express), served under `/api/inventory` |
| Database | A dedicated PostgreSQL, migrations in `server/migrations` |
| Login, organisations, roles | The existing Supabase login. The API verifies each token there and reads the role from `org_members` |

The Products, Check In, Check Out, Transfers and Audits pages are separate. They still use the Supabase database and do not share stock with the Stock Register.

### Tables

- `inventory_items`: one row per item. `opening_quantity` is fixed when the item is created. `available_quantity` is maintained by a trigger.
- `inventory_requests`: belongs to an item; holds requested, approved, issued and returned quantities and the status.
- `inventory_movements`: belongs to an item, and to a request when issued or returned against one. It cannot be edited or deleted.
- `inventory_location_changes`: every change of storage location, with the old and new place. It cannot be edited or deleted.
- `inventory_item_images`: one optional photo per item.
- `inventory_barcode_numbers`: the last generated barcode number of each organisation.
- `inventory_audit_logs`: who created, edited or archived items, and who decided requests.

### Stock rule

Available = opening + `STOCK_IN` + `RETURN` − `ISSUE` − `DAMAGED` − `LOST` ± `ADJUSTMENT`

Quantities allow 3 decimal places. The item row is locked while a movement is saved, so two people cannot issue the same stock, and the database refuses a negative balance. Only `ADJUSTMENT` may be negative, and it needs a reason, as do `DAMAGED` and `LOST`.

### Office use and outside

`inventory_requests.issue_type` (migration `004_inventory_office_use.sql`) is `OUTSIDE` or `OFFICE`. Both reduce the available quantity, so the same stock cannot be handed out twice. An item also shows how much is in office use and how much is outside: issued, not returned, and the request not closed. Stock in the office is therefore available plus in office use. **Close** a request when the stock is used up and will not come back. Requests from before migration 004 count as outside.

### Requests

`PENDING` → `APPROVED` or `REJECTED` → `PARTIALLY_ISSUED` → `ISSUED` → `CLOSED` (everything returned, or closed by hand). A pending or approved request can be `CANCELLED`. A smaller quantity than requested can be approved. Creating or approving a request does not change or reserve stock; issuing does.

### Barcode scanner

Scan on any signed-in page and the popup opens there. It works with any USB scanner that types like a keyboard and ends with Enter; no browser extension or setting is needed. Other tabs and websites are never read.

- `src/hooks/useBarcodeScanner.ts` recognises a scan by its speed: at least 3 characters, averaging 50 ms or less apart, then Enter. Ordinary typing is left alone. Characters that landed in a field are taken out again, and focused buttons are not pressed.
- `src/components/inventory/ScanProvider.tsx` holds the popup above all pages (see `src/App.tsx`), so data reloads never close or reset it and the page underneath keeps its state. Changing page or organisation closes it.
- While a form or another dialog is open, no popup opens and the scan stays in the form. A scan replaces the item form's Barcode field and is removed from quantity and date fields.
- With the scan popup open, the same barcode is ignored and a different one shows that product instead.
- **Stock Register → Scan Barcode** (`/inventory/scan`) is for typing or pasting a barcode, and lists recent scans.

After a scan:

- **Barcode found:** a popup shows the item, its stock, location and latest activity, with the actions the user is allowed to do.
  - **Check Out** is for stock that leaves the office. It needs the person and a reason.
  - **Office Use** is for stock that stays in the office with a person. It needs the person it is issued to and the location in the office.
  - Both also record who issued it (the signed-in user unless changed), and store the request, that person's approval and the `ISSUE` together (Admin, Manager). Requests that are already approved are listed, so that stock can be issued against them instead. Staff get **Request Check Out** and **Request Office Use**, which wait for approval.
  - **Check In** records a `STOCK_IN`. When someone still has the item, it first asks whether that stock came back (a `RETURN`, which takes it off the person's name) or new stock arrived. Its location is noted on the movement and does not move the item.
  - **Who has it now** lists each person, place, quantity, issuer and date, with **Return**. Staff see only their own. This, or a request's **Return** button, is the only way to return stock, and never more than is still out. New stock goes in with **Check In**.
  - **Change Location** moves the whole item and records the old and new location, quantity, date, person responsible, reason and user.
- **Barcode not found:** an Admin can choose **Accept / Add Product**, which opens the item form with the barcode filled in, or **Reject / Cancel**, which saves nothing. Others are told to ask an admin.

A scan never changes stock by itself. Scans are ignored while a lookup is running, Enter does not submit the forms, and each confirmed form carries an `operation_id` that the database accepts only once.

Barcode rules (`inventory_items.barcode`, migration `002_inventory_barcodes.sql`):

- Optional, up to 100 printable ASCII characters. Outer spaces are removed. Kept as text, so leading zeros and upper or lower case matter.
- Unique within an organisation. Archived items keep their barcode. Two organisations may use the same one.
- Existing items get a barcode through **Edit** on the item page or in the menu on the Items page.

### Generated barcodes and labels

For items that come without a barcode. An Admin uses **Generate barcode** on the item page, or for several items at once on **Stock Register → Print Labels** (`/inventory/labels`).

- Codes look like `MS-000123` and count up separately for each organisation (`inventory_barcode_numbers`, migration `005_inventory_barcode_numbers.sql`). A number is never used twice, codes that already exist are skipped, and an existing barcode is never replaced.
- Labels are printed as Code 128, which returns exactly the stored characters. Company barcodes can be printed again too. Each label shows the name, barcode and, if wanted, the storage location.
- The number of stickers follows the available stock: one for each piece. Stock measured in metres, kg or litres, and items with no stock, get one. Type a number for an exact amount, or use **Fill the page** (the chosen items share its stickers evenly) or **1 each**. **Match stock** goes back.
- Sheets are A4: five common sticker sheets, or your own label size, number across and down, gaps and position. The browser remembers the last size. **Start at sticker number** uses up a part-used sheet.
- Print at 100% scale, not "Fit to page", and test on plain paper first. The page warns when a barcode is too long for the label.
- Everyone who can view items can print labels. `src/lib/labels.ts` holds the sheet sizes and encoding (JsBarcode).

### Product images

An Admin can add, change or remove one image per item in the add and edit forms. The browser shrinks it to at most 1024 pixels (JPEG) before upload. The API accepts JPG, PNG and WebP up to 2 MB, checked by content. Images are stored in PostgreSQL (`inventory_item_images`, migration `003_inventory_item_images.sql`), so database backups include them, and are shown in the scan popup, the item list and the item page. Everyone who can view the item can see its image. A picture the browser cannot open, such as HEIC in most browsers, is refused with a message.

### Permissions

Defined in `server/src/permissions.ts` and checked by the API on every call.

| Existing role | Can do |
|---|---|
| Admin (`org_admin`) | Everything, including items, stock in, location changes, damaged, lost and adjustments |
| Manager (`inventory_manager`) | View; check out and office use without an earlier request; create, approve, issue and return requests; reports |
| Staff (`staff`) | View items, create requests, see and cancel their own requests |
| Viewer (`viewer`) | View items, requests and history |

A role change takes effect within 30 seconds.

### API

All paths start with `/api/inventory` and need `Authorization: Bearer <login token>` and `X-Org-Id`, except `GET /health`.

- `GET /me`, `GET /dashboard`
- `GET|POST /items`, `GET /items/filters`, `GET|PATCH /items/:id`, `POST /items/:id/archive|restore`
- `GET /items/:id/image`; to change it, send `image` (base64, or `null` to remove) when creating or editing an item
- `POST /items/barcodes` (`item_ids`, up to 200) creates the missing barcodes
- `GET /items/by-barcode?barcode=...` (`item` is `null` when the barcode is unknown)
- `POST /items/:id/issue` (`issue_type`: `OUTSIDE` for check out, `OFFICE` for office use), `POST /items/:id/location` (change location)
- `GET|POST /movements` (filter by `movement_type` and `issue_type`)
- `GET|POST /requests`, `POST /requests/:id/approve|reject|cancel|issue|return|close`
- `GET /reports/stock|low-stock|movements|location-changes|requests` (CSV)

### Run locally

Needs Node.js 24 and a PostgreSQL database. Set `DATABASE_URL`, `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` for the API.

```sh
npm run server:migrate
npm run server        # port 3001; `npm run dev` forwards /api to it
```

### Checks

```sh
npm test              # starts its own temporary PostgreSQL
npm run typecheck
npm run lint
npm run build
```

### Import existing stock

Accepts `.xlsx` and `.csv`. The first row naming both an item and a quantity is used as the heading row. Recognised columns: item name, barcode, quantity, unit, category, description, minimum stock, storage location, project, person requesting, date.

```sh
npm run inventory:import -- stock.xlsx --org <organisation id> --dry-run
npm run inventory:import -- stock.xlsx --org <organisation id>
```

It prints how many rows were imported, skipped and rejected, with the reason for each. The file is only read, the original row is kept with the item, and running it again does not create duplicates or change stock.

### Deploy with Docker

`deploy/docker-compose.yml` runs the web page, the API and a PostgreSQL used only by this application. Copy `deploy/.env.example` to `deploy/.env` on the server and fill it in.

```sh
cd deploy
# Back up first when updating an existing installation:
docker compose exec -T db pg_dump -U stocknest -Fc stocknest > ~/stocknest-$(date +%Y%m%d-%H%M%S).dump
docker compose up -d --build     # also applies pending migrations
docker compose ps
curl http://<WEB_BIND>/api/inventory/health
```

### Known limitations

- The Stock Register needs the Supabase login to be reachable.
- Approving does not reserve stock, so an approved request can still find too little left to issue.
- Storage location is text on each item; one item is not split across several locations.
- Barcode type (EAN, Code 128 and so on) is not stored; the scanner only sends the characters.
- The scanner must be set to send Enter after each barcode; otherwise only the Scan Barcode page works, by pressing Enter or Search.
- The older Check In and Check Out pages in the Inventory menu are separate from the popup's buttons and do not share stock with them. They also open the Stock Register popup when scanned. To add a product there, type its barcode or name.
- The Label Center page in the Inventory menu is a separate demo with made-up products and does not print. Use Print Labels in the Stock Register.
- The camera needs HTTPS, so camera scanning on other pages does not work over a plain `http://` address.

import type { Identity } from "./auth.ts";
import { photoKey, type PhotoStore } from "./photos.ts";
import { transaction, type Client, type Pool, type Queryable } from "./db.ts";
import { badRequest, conflict, forbidden, notFound } from "./errors.ts";
import { permissionsFor, type Permission } from "./permissions.ts";
import type {
  ChangeLocation, CreateItem, CreateMovement, CreateRequest, GivePermanently, ImportProducts, IssueItem, ItemImage, RequestMovement,
  UpdateItem,
} from "./validation.ts";
import { barcode as barcodeRule } from "./validation.ts";

export const STOCK_STATUS = `CASE
  WHEN i.available_quantity = 0 THEN 'OUT_OF_STOCK'
  WHEN i.available_quantity <= i.min_stock_level THEN 'LOW_STOCK'
  ELSE 'IN_STOCK' END`;

/** Issued and expected back. A request closed by hand is not coming back. */
const STILL_OUT = "r.status IN ('PARTIALLY_ISSUED', 'ISSUED') AND r.issued_quantity > r.returned_quantity";
const outQuantity = (type: "OFFICE" | "OUTSIDE") => `(SELECT COALESCE(sum(r.issued_quantity - r.returned_quantity), 0)
  FROM inventory_requests r WHERE r.org_id = i.org_id AND r.item_id = i.id AND r.issue_type = '${type}' AND ${STILL_OUT})`;

const ITEM_COLUMNS = `i.parent_id,
  (SELECT p.name FROM inventory_items p WHERE p.org_id = i.org_id AND p.id = i.parent_id) AS parent_name,
  (SELECT count(*) FROM inventory_items c WHERE c.org_id = i.org_id AND c.parent_id = i.id AND c.status = 'ACTIVE')::int AS contents_count,
  i.id, i.barcode, i.name, i.notes, i.category, i.description, i.unit, i.opening_quantity,
  i.available_quantity, i.min_stock_level, i.storage_location, i.project, i.status,
  i.created_by_name, i.created_at, i.updated_at,
  (SELECT g.id FROM inventory_item_images g WHERE g.org_id = i.org_id AND g.item_id = i.id) AS image_id,
  ${outQuantity("OFFICE")} AS office_quantity, ${outQuantity("OUTSIDE")} AS outside_quantity, ${STOCK_STATUS} AS stock_status`;

const MOVEMENT_USE = "(SELECT r.issue_type FROM inventory_requests r WHERE r.org_id = m.org_id AND r.id = m.request_id)";
const MOVEMENT_COLUMNS = `m.id, m.item_id, i.name AS item_name, i.unit, m.movement_type, m.quantity,
  m.quantity_change, m.balance_after, m.person_requesting, m.handled_by, m.reference, m.project,
  m.department, m.location, m.movement_date, m.reason, m.notes, m.request_id, m.created_by_name,
  m.created_at, ${MOVEMENT_USE} AS issue_type`;

const lastIssue = (column: string) => `(SELECT ${column} FROM inventory_movements l
  WHERE l.org_id = r.org_id AND l.request_id = r.id AND l.movement_type = 'ISSUE' ORDER BY l.seq DESC LIMIT 1)`;
const REQUEST_COLUMNS = `r.id, r.issue_type,
  ${lastIssue("COALESCE(l.handled_by, l.created_by_name)")} AS issued_by_name, ${lastIssue("l.movement_date")} AS issued_on, r.item_id, i.name AS item_name, i.unit, i.available_quantity,
  r.requested_by, r.requested_by_name, r.person_requesting, r.requested_quantity, r.approved_quantity,
  r.issued_quantity, r.returned_quantity,
  COALESCE(r.approved_quantity, 0) - r.issued_quantity AS quantity_to_issue,
  r.issued_quantity - r.returned_quantity AS quantity_to_return,
  r.project, r.department, r.location, r.required_date, r.reason, r.notes, r.status,
  r.approved_by_name, r.approved_at, r.approval_notes, r.issued_at, r.created_at, r.updated_at`;

const JOIN_ITEM = (alias: string) =>
  `JOIN inventory_items i ON i.org_id = ${alias}.org_id AND i.id = ${alias}.item_id`;

const can = (who: Identity, permission: Permission) => permissionsFor(who.role).includes(permission);

/** Collects WHERE conditions with numbered parameters. */
class Filter {
  values: unknown[] = [];
  private parts: string[] = [];
  add(sql: string, value: unknown) {
    this.values.push(value);
    this.parts.push(sql.replaceAll("?", `$${this.values.length}`));
  }
  get where() {
    return this.parts.join(" AND ");
  }
}

async function page(db: Queryable, select: string, from: string, filter: Filter, order: string,
  { page: number, page_size }: { page: number; page_size: number }) {
  const n = filter.values.length;
  const [rows, count] = await Promise.all([
    db.query(`SELECT ${select} FROM ${from} WHERE ${filter.where} ORDER BY ${order} LIMIT $${n + 1} OFFSET $${n + 2}`,
      [...filter.values, page_size, (number - 1) * page_size]),
    db.query(`SELECT count(*) AS total FROM ${from} WHERE ${filter.where}`, filter.values),
  ]);
  return { rows: rows.rows, total: count.rows[0].total as number, page: number, page_size };
}

export const audit = (db: Queryable, who: Identity, action: string, entity: string, id: string | null, meta: unknown = {}) =>
  db.query(
    `INSERT INTO inventory_audit_logs (org_id, user_id, user_name, action, entity, entity_id, meta)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [who.orgId, who.userId, who.userName, action, entity, id, JSON.stringify(meta)],
  );

// ---------------------------------------------------------------- items

interface ItemFilters {
  search?: string; category?: string; location?: string; stock_status?: string; status: string;
  top?: "1"; page: number; page_size: number;
}

export function listItems(db: Pool, who: Identity, query: ItemFilters) {
  const filter = new Filter();
  filter.add("i.org_id = ?", who.orgId);
  filter.add("i.status = ?", query.status);
  if (query.search) {
    filter.add(
      "concat_ws(' ', i.name, i.barcode, i.category, i.description, i.storage_location, i.project) ILIKE ?",
      `%${query.search.replace(/[\\%_]/g, "\\$&")}%`,
    );
  }
  if (query.category) filter.add("i.category = ?", query.category);
  if (query.location) filter.add("i.storage_location = ?", query.location);
  if (query.stock_status) filter.add(`${STOCK_STATUS} = ?`, query.stock_status);
  // The main list: what is inside another listed item is shown on that item's own page.
  if (query.top) {
    filter.add(`NOT EXISTS (SELECT 1 FROM inventory_items p
      WHERE p.org_id = i.org_id AND p.id = i.parent_id AND p.status = ?)`, query.status);
  }
  return page(db, ITEM_COLUMNS, "inventory_items i", filter, "lower(i.name), i.id", query);
}

export async function itemFilters(db: Pool, who: Identity) {
  const { rows } = await db.query(
    `SELECT COALESCE(array_agg(DISTINCT category) FILTER (WHERE category IS NOT NULL), '{}') AS categories,
            COALESCE(array_agg(DISTINCT storage_location) FILTER (WHERE storage_location IS NOT NULL), '{}') AS locations
     FROM inventory_items WHERE org_id = $1 AND status = 'ACTIVE'`, [who.orgId]);
  return rows[0];
}

export async function getItem(db: Queryable, who: Identity, id: string) {
  const { rows } = await db.query(
    `SELECT ${ITEM_COLUMNS} FROM inventory_items i WHERE i.org_id = $1 AND i.id = $2`, [who.orgId, id]);
  if (!rows[0]) throw notFound("Item");
  return rows[0];
}

export async function itemDetails(db: Pool, who: Identity, id: string) {
  const item = await getItem(db, who, id);
  const contents = (await db.query(
    `SELECT ${ITEM_COLUMNS} FROM inventory_items i WHERE i.org_id = $1 AND i.parent_id = $2 AND i.status = 'ACTIVE'
      ORDER BY lower(i.name), i.id`, [who.orgId, id])).rows;
  const [totals, requests, usage, imported, locations, out, permanent] = await Promise.all([
    db.query(
      `SELECT COALESCE(sum(quantity) FILTER (WHERE movement_type = 'STOCK_IN'), 0) AS received,
              COALESCE(sum(quantity) FILTER (WHERE movement_type = 'ISSUE'), 0) AS issued,
              COALESCE(sum(quantity) FILTER (WHERE movement_type = 'RETURN'), 0) AS returned,
              COALESCE(sum(quantity) FILTER (WHERE movement_type = 'DAMAGED'), 0) AS damaged,
              COALESCE(sum(quantity) FILTER (WHERE movement_type = 'LOST'), 0) AS lost,
              COALESCE(sum(quantity) FILTER (WHERE movement_type = 'ADJUSTMENT'), 0) AS adjusted
       FROM inventory_movements WHERE org_id = $1 AND item_id = $2`, [who.orgId, id]),
    db.query(
      `SELECT ${REQUEST_COLUMNS} FROM inventory_requests r ${JOIN_ITEM("r")}
       WHERE r.org_id = $1 AND r.item_id = $2 AND ($3 OR r.requested_by = $4)
       ORDER BY r.created_at DESC LIMIT 50`,
      [who.orgId, id, can(who, "requests.view_all"), who.userId]),
    can(who, "movements.view")
      ? db.query(
        `SELECT person_requesting, project, department,
                COALESCE(sum(quantity) FILTER (WHERE movement_type = 'ISSUE'), 0) AS issued,
                COALESCE(sum(quantity) FILTER (WHERE movement_type = 'RETURN'), 0) AS returned,
                max(movement_date) AS last_date
         FROM inventory_movements
         WHERE org_id = $1 AND item_id = $2 AND movement_type IN ('ISSUE', 'RETURN')
         GROUP BY person_requesting, project, department ORDER BY last_date DESC LIMIT 100`,
        [who.orgId, id])
      : { rows: [] },
    // The original spreadsheet row, which may name the person it was issued to.
    can(who, "movements.view")
      ? db.query("SELECT import_source FROM inventory_items WHERE org_id = $1 AND id = $2", [who.orgId, id])
      : { rows: [] },
    can(who, "movements.view") ? locationChanges(db, who, id, 100) : { rows: [] },
    stillOut(db, who, id),
    db.query(
      `SELECT ${REQUEST_COLUMNS} FROM inventory_requests r ${JOIN_ITEM("r")}
       WHERE r.org_id = $1 AND r.item_id = $2 AND r.issue_type = 'PERMANENT' AND ($3 OR r.requested_by = $4)
       ORDER BY r.issued_at DESC, lower(r.person_requesting) LIMIT 500`,
      [who.orgId, id, can(who, "requests.view_all"), who.userId]),
  ]);
  return {
    ...item, contents, totals: totals.rows[0], requests: requests.rows, usage: usage.rows,
    import_source: imported.rows[0]?.import_source ?? null, location_changes: locations.rows,
    out_requests: out.rows, permanent_requests: permanent.rows,
  };
}

/** Who has the item now. People without `requests.view_all` see only their own. */
const stillOut = (db: Queryable, who: Identity, itemId: string) => db.query(
  `SELECT ${REQUEST_COLUMNS} FROM inventory_requests r ${JOIN_ITEM("r")}
   WHERE r.org_id = $1 AND r.item_id = $2 AND ${STILL_OUT} AND ($3 OR r.requested_by = $4)
   ORDER BY r.issued_at DESC LIMIT 100`, [who.orgId, itemId, can(who, "requests.view_all"), who.userId]);

const locationChanges = (db: Queryable, who: Identity, itemId: string, limit: number) => db.query(
  `SELECT id, from_location, to_location, quantity, change_date, person_responsible, reason, notes,
          created_by_name, created_at
   FROM inventory_location_changes WHERE org_id = $1 AND item_id = $2 ORDER BY seq DESC LIMIT $3`,
  [who.orgId, itemId, limit]);

/** The item with this barcode in the caller's organisation, or null when there is none. */
export async function findByBarcode(db: Pool, who: Identity, barcode: string) {
  const { rows } = await db.query(
    `SELECT ${ITEM_COLUMNS} FROM inventory_items i WHERE i.org_id = $1 AND i.barcode = $2`, [who.orgId, barcode]);
  const item = rows[0];
  if (!item) return { item: null };
  const none = { rows: [] };
  const [movement, location, requests, out] = await Promise.all([
    can(who, "movements.view")
      ? db.query(`SELECT ${MOVEMENT_COLUMNS} FROM inventory_movements m ${JOIN_ITEM("m")}
          WHERE m.org_id = $1 AND m.item_id = $2 ORDER BY m.seq DESC LIMIT 1`, [who.orgId, item.id])
      : none,
    can(who, "movements.view") ? locationChanges(db, who, item.id, 1) : none,
    // Already approved, so a check-out should normally use one of these.
    can(who, "stock.issue")
      ? db.query(`SELECT ${REQUEST_COLUMNS} FROM inventory_requests r ${JOIN_ITEM("r")}
          WHERE r.org_id = $1 AND r.item_id = $2 AND r.status IN ('APPROVED', 'PARTIALLY_ISSUED')
          ORDER BY r.created_at LIMIT 20`, [who.orgId, item.id])
      : none,
    stillOut(db, who, item.id),
  ]);
  return {
    item, last_movement: movement.rows[0] ?? null, last_location_change: location.rows[0] ?? null,
    approved_requests: requests.rows, out_requests: out.rows,
  };
}

export function createItem(db: Pool, who: Identity, input: CreateItem, photos?: PhotoStore) {
  return transaction(db, async (tx) => {
    let place = input.storage_location;
    if (input.parent_id) {
      const box = await getItem(tx, who, input.parent_id);
      if (box.parent_id) throw conflict("nested_box", `${box.name} is already inside another item`);
      // what is inside a box is where the box is
      place = box.storage_location;
    }
    const { rows } = await tx.query(
      `INSERT INTO inventory_items (org_id, name, category, description, unit, opening_quantity,
         min_stock_level, storage_location, project, created_by, created_by_name, barcode, notes, parent_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
      [who.orgId, input.name, input.category, input.description, input.unit, input.opening_quantity,
        input.min_stock_level, place, input.project, who.userId, who.userName,
        input.barcode ?? null, input.notes, input.parent_id ?? null]);
    if (input.image) await saveImage(tx, who, rows[0].id, input.image, photos);
    await audit(tx, who, "create", "inventory_item", rows[0].id, withoutImage(input));
    return getItem(tx, who, rows[0].id);
  });
}

/**
 * Copies products of the old pages into the register. A product is known by its old id,
 * so copying again skips what is already there and never changes stock.
 */
export function importProducts(db: Pool, who: Identity, { products }: ImportProducts) {
  return transaction(db, async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`inventory-import:${who.orgId}`]);
    const report = { imported: 0, skipped: 0, rejected: [] as string[], without_barcode: [] as string[] };
    for (const product of products) {
      const name = product.name.trim();
      const key = `product:${product.source_id}`;
      const found = await tx.query("SELECT 1 FROM inventory_items WHERE org_id = $1 AND import_key = $2", [who.orgId, key]);
      if (found.rowCount) { report.skipped++; continue; }
      if (!name) { report.rejected.push(`A product without a name (${product.sku ?? product.source_id})`); continue; }
      if (product.quantity < 0) { report.rejected.push(`${name}: the old quantity is below zero`); continue; }

      let code = barcodeRule.safeParse(product.barcode ?? "").data ?? null;
      if (code) {
        const used = await tx.query("SELECT 1 FROM inventory_items WHERE org_id = $1 AND barcode = $2", [who.orgId, code]);
        if (used.rowCount) code = null;
      }
      if (product.barcode && !code) report.without_barcode.push(`${name} (${product.barcode})`);

      // The register has no price or SKU columns, so they are written in the notes.
      const notes = [product.notes, product.sku && `SKU: ${product.sku}`,
        product.cost_price ? `Cost price: ${product.cost_price}` : null,
        product.selling_price ? `Selling price: ${product.selling_price}` : null,
        product.barcode && !code ? `Old barcode: ${product.barcode}` : null].filter(Boolean).join("\n") || null;

      const { rows } = await tx.query(
        `INSERT INTO inventory_items (org_id, name, category, unit, opening_quantity, min_stock_level,
           storage_location, barcode, notes, import_key, import_source, created_by, created_by_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
        [who.orgId, name, product.category, product.unit ?? "piece", product.quantity,
          Math.max(0, product.min_stock_level), product.storage_location, code, notes, key,
          JSON.stringify(product), who.userId, who.userName]);
      await audit(tx, who, "import", "inventory_item", rows[0].id, { source_id: product.source_id });
      report.imported++;
    }
    return report;
  });
}

/** Call with the item locked or new. Null removes the photo. */
async function saveImage(tx: Client, who: Identity, itemId: string, image: ItemImage | null, photos?: PhotoStore) {
  await tx.query("DELETE FROM inventory_item_images WHERE org_id = $1 AND item_id = $2", [who.orgId, itemId]);
  if (!image) return;
  // Stored first: if that fails, nothing is saved. A replaced photo stays in storage.
  const key = photos ? photoKey(who.orgId, image.data, image.contentType) : null;
  if (photos && key) await photos.put(key, image.data);
  await tx.query("INSERT INTO inventory_item_images (org_id, item_id, content_type, data, object_key) VALUES ($1, $2, $3, $4, $5)",
    [who.orgId, itemId, image.contentType, key ? null : image.data, key]);
}

/** The audit log notes that a photo changed, not the photo itself. */
const withoutImage = ({ image, ...rest }: CreateItem | UpdateItem) =>
  (image === undefined ? rest : { ...rest, image: image ? "changed" : "removed" });

export async function itemImage(db: Pool, who: Identity, id: string, photos?: PhotoStore): Promise<ItemImage> {
  const { rows } = await db.query(
    `SELECT content_type AS "contentType", data, object_key AS key FROM inventory_item_images WHERE org_id = $1 AND item_id = $2`, [who.orgId, id]);
  if (!rows[0]) throw notFound("Image");
  const { contentType, data, key } = rows[0];
  if (!key) return { contentType, data };
  if (!photos) throw notFound("Image");
  return { contentType, data: await photos.get(key) };
}

const EDITABLE = [
  "name", "category", "description", "unit", "min_stock_level", "project", "barcode", "notes",
] as const;

export function updateItem(db: Pool, who: Identity, id: string, input: UpdateItem, photos?: PhotoStore) {
  const fields = EDITABLE.filter((field) => input[field] !== undefined);
  if (!fields.length && input.image === undefined) throw badRequest("Nothing to update");
  return transaction(db, async (tx) => {
    const before = await lockItem(tx, who, id);
    if (input.unit !== undefined && input.unit !== before.unit) {
      const used = await tx.query(
        "SELECT 1 FROM inventory_movements WHERE org_id = $1 AND item_id = $2 LIMIT 1", [who.orgId, id]);
      if (used.rowCount) throw conflict("unit_in_use", "The unit cannot change once stock has moved");
    }
    if (input.image !== undefined) await saveImage(tx, who, id, input.image, photos);
    if (fields.length) await tx.query(
      `UPDATE inventory_items SET ${fields.map((f, i) => `${f} = $${i + 3}`).join(", ")}
       WHERE org_id = $1 AND id = $2`,
      [who.orgId, id, ...fields.map((field) => input[field])]);
    await audit(tx, who, "update", "inventory_item", id, {
      before: Object.fromEntries(fields.map((field) => [field, before[field]])), after: withoutImage(input),
    });
    return getItem(tx, who, id);
  });
}

/** The next free code of the organisation, such as MS-000123. Codes that were typed in by hand are skipped. */
async function nextBarcode(tx: Client, who: Identity): Promise<string> {
  for (;;) {
    const { rows } = await tx.query(
      `INSERT INTO inventory_barcode_numbers AS n (org_id, last_number) VALUES ($1, 1)
       ON CONFLICT (org_id) DO UPDATE SET last_number = n.last_number + 1 RETURNING last_number`, [who.orgId]);
    const barcode = `MS-${String(rows[0].last_number).padStart(6, "0")}`;
    const used = await tx.query("SELECT 1 FROM inventory_items WHERE org_id = $1 AND barcode = $2", [who.orgId, barcode]);
    if (!used.rowCount) return barcode;
  }
}

/** Gives each of these items that has no barcode its own one. Existing barcodes never change. */
export function generateBarcodes(db: Pool, who: Identity, itemIds: string[]) {
  const ids = [...new Set(itemIds.map((id) => id.toLowerCase()))];
  return transaction(db, async (tx) => {
    // Locked in one fixed order, so that two people doing this together cannot block each other.
    const { rows } = await tx.query(
      "SELECT id, barcode, status FROM inventory_items WHERE org_id = $1 AND id = ANY($2::uuid[]) ORDER BY id FOR UPDATE",
      [who.orgId, ids]);
    if (rows.length !== ids.length) throw notFound("Item");
    const items = new Map(rows.map((row) => [row.id, row]));
    for (const id of ids) {
      const item = items.get(id);
      if (item.barcode) continue;
      if (item.status === "ARCHIVED") throw conflict("item_archived", "This item is archived");
      const barcode = await nextBarcode(tx, who);
      await tx.query("UPDATE inventory_items SET barcode = $3 WHERE org_id = $1 AND id = $2", [who.orgId, id, barcode]);
      await audit(tx, who, "update", "inventory_item", id, { before: { barcode: null }, after: { barcode } });
    }
    const saved = await tx.query(
      `SELECT ${ITEM_COLUMNS} FROM inventory_items i WHERE i.org_id = $1 AND i.id = ANY($2::uuid[])`, [who.orgId, ids]);
    return { rows: saved.rows };
  });
}

export function setItemStatus(db: Pool, who: Identity, id: string, status: "ACTIVE" | "ARCHIVED") {
  return transaction(db, async (tx) => {
    await lockItem(tx, who, id);
    if (status === "ARCHIVED") {
      const open = await tx.query(
        `SELECT 1 FROM inventory_requests WHERE org_id = $1 AND item_id = $2
           AND status IN ('PENDING', 'APPROVED', 'PARTIALLY_ISSUED') LIMIT 1`, [who.orgId, id]);
      if (open.rowCount) {
        throw conflict("open_requests", "This item has open requests. Finish or cancel them before archiving.");
      }
    }
    await tx.query("UPDATE inventory_items SET status = $3 WHERE org_id = $1 AND id = $2", [who.orgId, id, status]);
    await audit(tx, who, status === "ARCHIVED" ? "archive" : "restore", "inventory_item", id);
    return getItem(tx, who, id);
  });
}

/** Moves the whole item: an item has one storage location. The database records the old one. */
export function changeLocation(db: Pool, who: Identity, id: string, input: ChangeLocation) {
  return transaction(db, async (tx) => {
    const item = await lockItem(tx, who, id);
    if (item.status === "ARCHIVED") throw conflict("item_archived", "This item is archived");
    await refuseRepeat(tx, who, "inventory_location_changes", input.operation_id);
    if (item.storage_location === input.to_location) throw badRequest("The item is already at this location");
    const { rows } = await tx.query(
      `INSERT INTO inventory_location_changes (org_id, item_id, to_location, change_date, person_responsible,
         reason, notes, operation_id, created_by, created_by_name)
       VALUES ($1,$2,$3,COALESCE($4::date, CURRENT_DATE),$5,$6,$7,$8,$9,$10)
       RETURNING id, from_location, to_location, quantity, change_date, person_responsible, reason, notes, created_by_name`,
      [who.orgId, id, input.to_location, input.change_date, input.person_responsible, input.reason,
        input.notes, input.operation_id ?? null, who.userId, who.userName]);
    return { item: await getItem(tx, who, id), location_change: rows[0] };
  });
}

// ------------------------------------------------------------ movements

/** Call with the item locked, so a repeated submission always sees the first one. */
async function refuseRepeat(tx: Client, who: Identity,
  table: "inventory_movements" | "inventory_location_changes", operationId?: string) {
  if (!operationId) return;
  const done = await tx.query(`SELECT 1 FROM ${table} WHERE org_id = $1 AND operation_id = $2`, [who.orgId, operationId]);
  if (done.rowCount) throw conflict("already_recorded", "This was already recorded. Nothing was changed again.");
}

/** Lock order is always request, then item, so concurrent operations cannot deadlock. */
export async function lockItem(tx: Client, who: Identity, id: string) {
  const { rows } = await tx.query(
    "SELECT * FROM inventory_items WHERE org_id = $1 AND id = $2 FOR UPDATE", [who.orgId, id]);
  if (!rows[0]) throw notFound("Item");
  return rows[0];
}

interface NewMovement {
  item_id: string; movement_type: string; quantity: number; request_id?: string;
  person_requesting?: string | null; handled_by?: string | null; reference?: string | null;
  project?: string | null; department?: string | null; location?: string | null;
  movement_date?: string | null; reason?: string | null; notes?: string | null; operation_id?: string;
}

export async function insertMovement(tx: Client, who: Identity, movement: NewMovement) {
  const item = await lockItem(tx, who, movement.item_id);
  await refuseRepeat(tx, who, "inventory_movements", movement.operation_id);
  // Items on loan can still come back after an item is archived.
  if (item.status === "ARCHIVED" && movement.movement_type !== "RETURN") {
    throw conflict("item_archived", "This item is archived");
  }
  const reduces = ["ISSUE", "DAMAGED", "LOST"].includes(movement.movement_type) || movement.quantity < 0;
  if (reduces && Math.abs(movement.quantity) > item.available_quantity) {
    throw conflict("insufficient_stock", `Only ${item.available_quantity} ${item.unit} available`);
  }
  const { rows } = await tx.query(
    `INSERT INTO inventory_movements (org_id, item_id, movement_type, quantity, person_requesting,
       handled_by, reference, project, department, location, movement_date, reason, notes, request_id,
       created_by, created_by_name, operation_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,COALESCE($11::date, CURRENT_DATE),$12,$13,$14,$15,$16,$17)
     RETURNING id`,
    [who.orgId, movement.item_id, movement.movement_type, movement.quantity,
      movement.person_requesting ?? null, movement.handled_by ?? who.userName, movement.reference ?? null,
      movement.project ?? null, movement.department ?? null, movement.location ?? null,
      movement.movement_date ?? null, movement.reason ?? null, movement.notes ?? null,
      movement.request_id ?? null, who.userId, who.userName, movement.operation_id ?? null]);
  const result = await tx.query(
    `SELECT ${MOVEMENT_COLUMNS} FROM inventory_movements m ${JOIN_ITEM("m")} WHERE m.id = $1`, [rows[0].id]);
  return result.rows[0];
}

const MOVEMENT_PERMISSION = {
  STOCK_IN: "stock.receive", DAMAGED: "stock.writeoff",
  LOST: "stock.writeoff", ADJUSTMENT: "stock.adjust",
} as const;

export function recordMovement(db: Pool, who: Identity, input: CreateMovement) {
  if (!can(who, MOVEMENT_PERMISSION[input.movement_type])) throw forbidden();
  return transaction(db, (tx) => insertMovement(tx, who, input));
}

export function listMovements(db: Pool, who: Identity, query: {
  item_id?: string; movement_type?: string; issue_type?: string; from?: string; to?: string; page: number; page_size: number;
}) {
  const filter = new Filter();
  filter.add("m.org_id = ?", who.orgId);
  if (query.item_id) filter.add("m.item_id = ?", query.item_id);
  if (query.movement_type) filter.add("m.movement_type = ?", query.movement_type);
  if (query.issue_type) filter.add(`${MOVEMENT_USE} = ?`, query.issue_type);
  if (query.from) filter.add("m.movement_date >= ?", query.from);
  if (query.to) filter.add("m.movement_date <= ?", query.to);
  return page(db, MOVEMENT_COLUMNS, `inventory_movements m ${JOIN_ITEM("m")}`, filter, "m.seq DESC", query);
}

// ------------------------------------------------------------- requests

async function getRequest(db: Queryable, who: Identity, id: string) {
  const { rows } = await db.query(
    `SELECT ${REQUEST_COLUMNS} FROM inventory_requests r ${JOIN_ITEM("r")} WHERE r.org_id = $1 AND r.id = $2`,
    [who.orgId, id]);
  if (!rows[0]) throw notFound("Request");
  return rows[0];
}

async function lockRequest(tx: Client, who: Identity, id: string, allowed: string[]) {
  const locked = await tx.query(
    "SELECT id FROM inventory_requests WHERE org_id = $1 AND id = $2 FOR UPDATE", [who.orgId, id]);
  if (!locked.rowCount) throw notFound("Request");
  const request = await getRequest(tx, who, id);
  if (!allowed.includes(request.status)) {
    throw conflict("wrong_status",
      `This request is ${request.status.toLowerCase().replace("_", " ")}, so this action is not available`);
  }
  return request;
}

export function listRequests(db: Pool, who: Identity, query: {
  status?: string; item_id?: string; page: number; page_size: number;
}) {
  const filter = new Filter();
  filter.add("r.org_id = ?", who.orgId);
  if (!can(who, "requests.view_all")) filter.add("r.requested_by = ?", who.userId);
  if (query.status) filter.add("r.status = ?", query.status);
  if (query.item_id) filter.add("r.item_id = ?", query.item_id);
  return page(db, REQUEST_COLUMNS, `inventory_requests r ${JOIN_ITEM("r")}`, filter, "r.created_at DESC, r.id", query);
}

export function createRequest(db: Pool, who: Identity, input: CreateRequest) {
  return transaction(db, async (tx) => {
    const item = await lockItem(tx, who, input.item_id);
    if (item.status === "ARCHIVED") throw conflict("item_archived", "This item is archived");
    const { rows } = await tx.query(
      `INSERT INTO inventory_requests (org_id, item_id, requested_by, requested_by_name, person_requesting,
         requested_quantity, project, department, location, required_date, reason, notes, issue_type)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
      [who.orgId, input.item_id, who.userId, who.userName, input.person_requesting, input.requested_quantity,
        input.project, input.department, input.location, input.required_date, input.reason, input.notes,
        input.issue_type]);
    await audit(tx, who, "create", "inventory_request", rows[0].id, input);
    return getRequest(tx, who, rows[0].id);
  });
}

export function decideRequest(db: Pool, who: Identity, id: string, decision: "APPROVED" | "REJECTED",
  input: { approved_quantity?: number; approval_notes: string | null }) {
  return transaction(db, async (tx) => {
    const request = await lockRequest(tx, who, id, ["PENDING"]);
    const quantity = decision === "APPROVED" ? input.approved_quantity ?? request.requested_quantity : null;
    if (quantity !== null && quantity > request.requested_quantity) {
      throw badRequest("Approved quantity cannot be more than the requested quantity");
    }
    await tx.query(
      `UPDATE inventory_requests SET status = $3, approved_quantity = $4, approval_notes = $5,
         approved_by = $6, approved_by_name = $7, approved_at = now() WHERE org_id = $1 AND id = $2`,
      [who.orgId, id, decision, quantity, input.approval_notes, who.userId, who.userName]);
    await audit(tx, who, decision === "APPROVED" ? "approve" : "reject", "inventory_request", id,
      { approved_quantity: quantity, approval_notes: input.approval_notes });
    return getRequest(tx, who, id);
  });
}

export function cancelRequest(db: Pool, who: Identity, id: string) {
  return transaction(db, async (tx) => {
    const request = await lockRequest(tx, who, id, ["PENDING", "APPROVED"]);
    if (request.requested_by !== who.userId && !can(who, "requests.approve")) {
      // Do not reveal other people's requests.
      throw can(who, "requests.view_all") ? forbidden() : notFound("Request");
    }
    await tx.query("UPDATE inventory_requests SET status = 'CANCELLED' WHERE org_id = $1 AND id = $2", [who.orgId, id]);
    await audit(tx, who, "cancel", "inventory_request", id);
    return getRequest(tx, who, id);
  });
}

const fromRequest = (request: Awaited<ReturnType<typeof getRequest>>, input: RequestMovement) => ({
  item_id: request.item_id, request_id: request.id, person_requesting: request.person_requesting,
  project: request.project, department: request.department, location: request.location,
  ...input, reason: input.reason ?? request.reason,
});

export function issueRequest(db: Pool, who: Identity, id: string, input: RequestMovement) {
  return transaction(db, async (tx) => {
    const request = await lockRequest(tx, who, id, ["APPROVED", "PARTIALLY_ISSUED"]);
    if (input.quantity > request.quantity_to_issue) {
      throw conflict("over_approved", `Only ${request.quantity_to_issue} ${request.unit} left to issue on this request`);
    }
    const movement = await insertMovement(tx, who, { ...fromRequest(request, input), movement_type: "ISSUE" });
    await tx.query(
      `UPDATE inventory_requests SET issued_quantity = issued_quantity + $3, issued_at = now(),
         status = CASE WHEN issued_quantity + $3 = approved_quantity THEN 'ISSUED' ELSE 'PARTIALLY_ISSUED' END
       WHERE org_id = $1 AND id = $2`, [who.orgId, id, input.quantity]);
    return { request: await getRequest(tx, who, id), movement };
  });
}

/**
 * Checks stock out, or issues it for office use, without an earlier request. The caller must be allowed to approve:
 * the request, their approval and the issue are recorded together.
 */
export function issueItem(db: Pool, who: Identity, id: string, input: IssueItem) {
  if (!can(who, "requests.approve")) throw forbidden();
  return transaction(db, (tx) => issueInTx(tx, who, id, input));
}

/** One issue inside a transaction: the request, its approval and the movement. */
export async function issueInTx(tx: Client, who: Identity, id: string, input: IssueItem) {
    if (!can(who, "requests.approve")) throw forbidden();
    await lockItem(tx, who, id);
    const { rows } = await tx.query(
      `INSERT INTO inventory_requests (org_id, item_id, requested_by, requested_by_name, person_requesting,
         requested_quantity, approved_quantity, issued_quantity, project, department, location, reason, notes,
         status, approved_by, approved_by_name, approved_at, issued_at, issue_type)
       VALUES ($1,$2,$3,$4,$5,$6,$6,$6,$7,$8,$9,$10,$11,'ISSUED',$3,$4,now(),now(),$12) RETURNING id`,
      [who.orgId, id, who.userId, who.userName, input.person_requesting, input.quantity, input.project,
        input.department, input.location, input.reason, input.notes, input.issue_type]);
    const movement = await insertMovement(tx, who,
      { ...input, item_id: id, movement_type: "ISSUE", request_id: rows[0].id });
    await audit(tx, who, "approve_and_issue", "inventory_request", rows[0].id,
      { quantity: input.quantity, issue_type: input.issue_type });
    return { request: await getRequest(tx, who, rows[0].id), movement };
}

/** Each person gets a request that is already closed, so nothing is waited for and nothing can be returned on it. */
export function givePermanently(db: Pool, who: Identity, id: string, input: GivePermanently) {
  if (!can(who, "requests.approve")) throw forbidden();
  return transaction(db, async (tx) => {
    const item = await lockItem(tx, who, id);
    const total = input.people.reduce((sum, p) => sum + Math.round(p.quantity * 1000), 0) / 1000;
    if (total > item.available_quantity) {
      throw conflict("insufficient_stock", `Only ${item.available_quantity} ${item.unit} available, and ${total} are needed`);
    }
    for (const [index, { person, quantity }] of input.people.entries()) {
      const { rows } = await tx.query(
        `INSERT INTO inventory_requests (org_id, item_id, requested_by, requested_by_name, person_requesting,
           requested_quantity, approved_quantity, issued_quantity, notes, status, approved_by, approved_by_name,
           approved_at, issued_at, issue_type)
         VALUES ($1,$2,$3,$4,$5,$6,$6,$6,$7,'CLOSED',$3,$4,now(),now(),'PERMANENT') RETURNING id`,
        [who.orgId, id, who.userId, who.userName, person, quantity, input.notes]);
      await insertMovement(tx, who, {
        item_id: id, movement_type: "ISSUE", quantity, request_id: rows[0].id, person_requesting: person,
        movement_date: input.movement_date, notes: input.notes,
        // One id for the whole form: a second submission is refused at its first line.
        operation_id: index === 0 ? input.operation_id : undefined,
      });
      await audit(tx, who, "give_permanently", "inventory_request", rows[0].id, { person, quantity });
    }
    return { people: input.people.length, quantity: total };
  });
}

export function returnRequest(db: Pool, who: Identity, id: string, input: RequestMovement) {
  return transaction(db, async (tx) => {
    const request = await lockRequest(tx, who, id, ["PARTIALLY_ISSUED", "ISSUED"]);
    if (input.quantity > request.quantity_to_return) {
      throw conflict("over_issued", `Only ${request.quantity_to_return} ${request.unit} still out on this request`);
    }
    const movement = await insertMovement(tx, who, { ...fromRequest(request, input), movement_type: "RETURN" });
    await tx.query(
      `UPDATE inventory_requests SET returned_quantity = returned_quantity + $3,
         status = CASE WHEN status = 'ISSUED' AND returned_quantity + $3 = issued_quantity THEN 'CLOSED' ELSE status END
       WHERE org_id = $1 AND id = $2`, [who.orgId, id, input.quantity]);
    return { request: await getRequest(tx, who, id), movement };
  });
}

/** Ends a request whose remaining quantity will not be issued or returned. */
export function closeRequest(db: Pool, who: Identity, id: string) {
  return transaction(db, async (tx) => {
    await lockRequest(tx, who, id, ["PARTIALLY_ISSUED", "ISSUED"]);
    await tx.query("UPDATE inventory_requests SET status = 'CLOSED' WHERE org_id = $1 AND id = $2", [who.orgId, id]);
    await audit(tx, who, "close", "inventory_request", id);
    return getRequest(tx, who, id);
  });
}

// ------------------------------------------------- dashboard and reports

export async function dashboard(db: Pool, who: Identity) {
  const seesMovements = can(who, "movements.view");
  const recent = (condition: string) => seesMovements
    ? db.query(`SELECT ${MOVEMENT_COLUMNS} FROM inventory_movements m ${JOIN_ITEM("m")}
        WHERE m.org_id = $1 ${condition} ORDER BY m.seq DESC LIMIT 8`, [who.orgId])
    : Promise.resolve({ rows: [] });
  const [totals, units, pending, issued, movements] = await Promise.all([
    db.query(
      `SELECT count(*) AS total_items,
              count(*) FILTER (WHERE ${STOCK_STATUS} = 'LOW_STOCK') AS low_stock,
              count(*) FILTER (WHERE ${STOCK_STATUS} = 'OUT_OF_STOCK') AS out_of_stock
       FROM inventory_items i WHERE i.org_id = $1 AND i.status = 'ACTIVE'`, [who.orgId]),
    // Metres and pieces cannot be added together, so availability is per unit.
    db.query(
      `SELECT unit, sum(available_quantity) AS quantity FROM inventory_items
       WHERE org_id = $1 AND status = 'ACTIVE' GROUP BY unit ORDER BY quantity DESC`, [who.orgId]),
    db.query(
      `SELECT count(*) AS pending FROM inventory_requests
       WHERE org_id = $1 AND status = 'PENDING' AND ($2 OR requested_by = $3)`,
      [who.orgId, can(who, "requests.view_all"), who.userId]),
    recent("AND m.movement_type = 'ISSUE'"),
    recent(""),
  ]);
  return {
    ...totals.rows[0], available_by_unit: units.rows, pending_requests: pending.rows[0].pending,
    recent_issues: issued.rows, recent_movements: movements.rows,
  };
}

const purposeName = (column: string) => `CASE ${column} WHEN 'OFFICE' THEN 'Office use' WHEN 'OUTSIDE' THEN 'Outside office' WHEN 'PERMANENT' THEN 'Given permanently' END`;
const REPORTS: Record<string, { sql: string; dated: boolean }> = {
  stock: {
    dated: false,
    sql: `SELECT i.barcode AS "Barcode", i.name AS "Item", i.category AS "Category", i.unit AS "Unit", i.opening_quantity AS "Opening",
        i.available_quantity AS "Available", ${outQuantity("OFFICE")} AS "In office use",
        ${outQuantity("OUTSIDE")} AS "Outside office", i.min_stock_level AS "Minimum", ${STOCK_STATUS} AS "Stock status",
        i.storage_location AS "Storage location", i.project AS "Project", i.status AS "Status"
      FROM inventory_items i WHERE i.org_id = $1 ORDER BY lower(i.name)`,
  },
  "low-stock": {
    dated: false,
    sql: `SELECT i.name AS "Item", i.category AS "Category", i.unit AS "Unit", i.available_quantity AS "Available",
        i.min_stock_level AS "Minimum", ${STOCK_STATUS} AS "Stock status", i.storage_location AS "Storage location"
      FROM inventory_items i WHERE i.org_id = $1 AND i.status = 'ACTIVE' AND ${STOCK_STATUS} <> 'IN_STOCK'
      ORDER BY i.available_quantity, lower(i.name)`,
  },
  "location-changes": {
    dated: true,
    sql: `SELECT c.change_date AS "Date", i.name AS "Item", i.barcode AS "Barcode", c.from_location AS "From",
        c.to_location AS "To", c.quantity AS "Quantity", i.unit AS "Unit", c.person_responsible AS "Person responsible",
        c.reason AS "Reason", c.notes AS "Notes", c.created_by_name AS "Changed by"
      FROM inventory_location_changes c ${JOIN_ITEM("c")}
      WHERE c.org_id = $1 AND ($2::date IS NULL OR c.change_date >= $2) AND ($3::date IS NULL OR c.change_date <= $3)
      ORDER BY c.seq`,
  },
  movements: {
    dated: true,
    sql: `SELECT m.movement_date AS "Date", i.name AS "Item", m.movement_type AS "Type",
        ${purposeName(MOVEMENT_USE)} AS "Use",
        m.quantity_change AS "Change", i.unit AS "Unit", m.balance_after AS "Balance after",
        m.person_requesting AS "Person", m.handled_by AS "Handled by", m.project AS "Project",
        m.department AS "Department", m.location AS "Location", m.reference AS "Reference",
        m.reason AS "Reason", m.notes AS "Notes", m.created_by_name AS "Recorded by"
      FROM inventory_movements m ${JOIN_ITEM("m")}
      WHERE m.org_id = $1 AND ($2::date IS NULL OR m.movement_date >= $2) AND ($3::date IS NULL OR m.movement_date <= $3)
      ORDER BY m.seq`,
  },
  requests: {
    dated: true,
    sql: `SELECT r.created_at::date AS "Requested on", i.name AS "Item", r.person_requesting AS "Person",
        ${purposeName("r.issue_type")} AS "Use", ${lastIssue("COALESCE(l.handled_by, l.created_by_name)")} AS "Issued by",
        r.requested_quantity AS "Requested", r.approved_quantity AS "Approved", r.issued_quantity AS "Issued",
        r.returned_quantity AS "Returned", i.unit AS "Unit", r.status AS "Status", r.project AS "Project",
        r.department AS "Department", r.location AS "Location", r.required_date AS "Required by",
        r.approved_by_name AS "Decided by", r.reason AS "Reason", r.notes AS "Notes"
      FROM inventory_requests r ${JOIN_ITEM("r")}
      WHERE r.org_id = $1 AND ($2::date IS NULL OR r.created_at::date >= $2) AND ($3::date IS NULL OR r.created_at::date <= $3)
      ORDER BY r.created_at`,
  },
};

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  // Stop spreadsheet programs from running text that looks like a formula.
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export async function report(db: Pool, who: Identity, name: string, range: { from?: string; to?: string }) {
  const definition = Object.hasOwn(REPORTS, name) ? REPORTS[name] : undefined;
  if (!definition) throw notFound("Report");
  const values = definition.dated ? [who.orgId, range.from ?? null, range.to ?? null] : [who.orgId];
  const result = await db.query({ text: definition.sql, values, rowMode: "array" });
  const lines = [result.fields.map((field) => field.name), ...result.rows as unknown[][]];
  return `\uFEFF${lines.map((line) => line.map(csvCell).join(",")).join("\r\n")}\r\n`;
}


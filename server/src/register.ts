import { z } from "zod";
import type { Identity } from "./auth.ts";
import { transaction, type Client, type Pool } from "./db.ts";
import { badRequest, conflict } from "./errors.ts";
import { audit, insertMovement, issueInTx, lockItem } from "./service.ts";
import { changeLocation, issueItem, positive, required, text, uuid, zeroOrMore } from "./validation.ts";

export const categoryInput = z.object({
  old: z.string().max(200).optional(), name: required("Name"), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#15803d"),
}).strict();
export const placeInput = z.object({
  old: z.string().max(200).optional(), name: required("Name"), type: z.enum(["Warehouse", "Room", "Rack", "Shelf", "Box"]).default("Room"),
  code: text(), parent: text(), capacity: text(),
}).strict();
export const nameInput = z.object({ name: required("Name") }).strict();
export const countInput = z.object({
  lines: z.array(z.object({ item_id: uuid, counted: zeroOrMore }).strict()).min(1, "Type at least one counted number").max(1000),
}).strict();
export const bulkInput = z.object({
  mode: z.enum(["in", "out"]),
  lines: z.array(z.object({ item_id: uuid, quantity: positive }).strict()).min(1, "Add at least one item").max(200),
  details: z.record(z.unknown()).default({}),
}).strict();

export const moveInput = changeLocation.omit({ operation_id: true })
  .extend({ item_ids: z.array(uuid).min(1, "Tick at least one item").max(500) });

/** The two lists work alike: a named thing that items point to by name. */
const KINDS = {
  categories: { table: "inventory_categories", column: "category", fields: ["color"] },
  places: { table: "inventory_places", column: "storage_location", fields: ["type", "code", "parent", "capacity"] },
} as const;
type Kind = keyof typeof KINDS;

/** Every saved name, and every name items already use, with how many items use it. */
export async function list(db: Pool, who: Identity, kind: Kind) {
  const { table, column, fields } = KINDS[kind];
  const { rows } = await db.query(
    `WITH used AS (SELECT ${column} AS name, count(*)::int AS items FROM inventory_items
                    WHERE org_id = $1 AND ${column} IS NOT NULL GROUP BY 1),
          saved AS (SELECT * FROM ${table} WHERE org_id = $1)
     SELECT name, ${fields.map((f) => `saved.${f}`).join(", ")}, COALESCE(used.items, 0) AS items
       FROM saved FULL JOIN used USING (name) ORDER BY lower(name)`, [who.orgId]);
  return rows;
}

export function save(db: Pool, who: Identity, kind: Kind, input: { old?: string; name: string } & Record<string, unknown>) {
  const { table, column, fields } = KINDS[kind];
  return transaction(db, async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`${table}:${who.orgId}`]);
    if (input.old !== input.name) {
      const taken = await tx.query(
        `SELECT 1 FROM ${table} WHERE org_id = $1 AND lower(name) = lower($2) AND name IS DISTINCT FROM $3
         UNION ALL SELECT 1 FROM inventory_items WHERE org_id = $1 AND lower(${column}) = lower($2) AND ${column} IS DISTINCT FROM $3 LIMIT 1`,
        [who.orgId, input.name, input.old ?? null]);
      if (taken.rowCount) throw conflict("name_taken", "That name is already used");
    }
    if (input.old && input.old !== input.name) {
      // A place only changes through a location change, so each item's history shows the rename.
      await tx.query(kind === "places"
        ? `INSERT INTO inventory_location_changes (org_id, item_id, to_location, person_responsible, reason, created_by, created_by_name)
           SELECT org_id, id, $3, $4, 'Place renamed', $5, $4 FROM inventory_items WHERE org_id = $1 AND storage_location = $2`
        : "UPDATE inventory_items SET category = $3 WHERE org_id = $1 AND category = $2",
      kind === "places" ? [who.orgId, input.old, input.name, who.userName, who.userId] : [who.orgId, input.old, input.name]);
      if (kind === "places") await tx.query("UPDATE inventory_places SET parent = $3 WHERE org_id = $1 AND parent = $2", [who.orgId, input.old, input.name]);
      await tx.query(`DELETE FROM ${table} WHERE org_id = $1 AND name = $2`, [who.orgId, input.old]);
    }
    const values = fields.map((f) => input[f] ?? null);
    await tx.query(
      `INSERT INTO ${table} (org_id, name, ${fields.join(", ")}) VALUES ($1, $2, ${fields.map((_, i) => `$${i + 3}`).join(", ")})
       ON CONFLICT (org_id, name) DO UPDATE SET ${fields.map((f) => `${f} = EXCLUDED.${f}`).join(", ")}`,
      [who.orgId, input.name, ...values]);
    await audit(tx, who, input.old ? "update" : "create", table, null, input);
    return { name: input.name };
  });
}

export function remove(db: Pool, who: Identity, kind: Kind, name: string) {
  const { table, column } = KINDS[kind];
  return transaction(db, async (tx) => {
    const used = await tx.query(`SELECT 1 FROM inventory_items WHERE org_id = $1 AND ${column} = $2 LIMIT 1`, [who.orgId, name]);
    if (used.rowCount) throw conflict("in_use", "Items still use this name");
    await tx.query(`DELETE FROM ${table} WHERE org_id = $1 AND name = $2`, [who.orgId, name]);
    await audit(tx, who, "delete", table, null, { name });
    return { name };
  });
}

/** Only an item nothing has ever happened to can be deleted; otherwise it is archived. */
export function deleteItem(db: Pool, who: Identity, id: string) {
  return transaction(db, async (tx) => {
    const item = await lockItem(tx, who, id);
    const used = await tx.query(
      `SELECT 1 FROM inventory_movements WHERE org_id = $1 AND item_id = $2
       UNION ALL SELECT 1 FROM inventory_location_changes WHERE org_id = $1 AND item_id = $2
       UNION ALL SELECT 1 FROM inventory_requests WHERE org_id = $1 AND item_id = $2 LIMIT 1`, [who.orgId, id]);
    if (used.rowCount) throw conflict("has_history", "This item has history, so archive it instead");
    await tx.query("DELETE FROM inventory_items WHERE org_id = $1 AND id = $2", [who.orgId, id]);
    await audit(tx, who, "delete", "inventory_item", id, { name: item.name });
    return { id };
  });
}

export const counts = async (db: Pool, who: Identity) => (await db.query(
  `SELECT id, created_at, checked, differences, counted_by FROM inventory_stock_counts
    WHERE org_id = $1 ORDER BY created_at DESC LIMIT 100`, [who.orgId])).rows;

/** Differences become adjustments, so the history shows what the count changed. */
export function saveCount(db: Pool, who: Identity, { lines }: z.output<typeof countInput>) {
  return transaction(db, async (tx: Client) => {
    let differences = 0;
    // Always in the same order, so two counts saved together cannot block each other.
    for (const line of [...lines].sort((a, b) => a.item_id.localeCompare(b.item_id))) {
      const item = await lockItem(tx, who, line.item_id);
      const change = Math.round((line.counted - Number(item.available_quantity)) * 1000) / 1000;
      if (!change) continue;
      await insertMovement(tx, who, { item_id: line.item_id, movement_type: "ADJUSTMENT", quantity: change, reason: "Stock count" });
      differences++;
    }
    await tx.query("INSERT INTO inventory_stock_counts (org_id, checked, differences, counted_by) VALUES ($1,$2,$3,$4)",
      [who.orgId, lines.length, differences, who.userName]);
    return { checked: lines.length, differences };
  });
}

/** Several items at once: all are saved, or none. */
export function saveBulk(db: Pool, who: Identity, { mode, lines, details }: z.output<typeof bulkInput>) {
  if (new Set(lines.map((l) => l.item_id)).size !== lines.length) throw badRequest("An item is in the list twice");
  return transaction(db, async (tx) => {
    for (const line of [...lines].sort((a, b) => a.item_id.localeCompare(b.item_id))) {
      if (mode === "out") {
        await issueInTx(tx, who, line.item_id, issueItem.parse({ ...details, quantity: line.quantity }));
      } else {
        const { movement_date, reference, location, notes } = details as Record<string, string | undefined>;
        await insertMovement(tx, who, { item_id: line.item_id, movement_type: "STOCK_IN", quantity: line.quantity,
          movement_date: movement_date || null, reference: reference || null, location: location || null, notes: notes || null });
      }
    }
    return { saved: lines.length };
  });
}

/** One place for several items: all are moved, or none. Items already there are left alone. */
export function moveItems(db: Pool, who: Identity, input: z.output<typeof moveInput>) {
  return transaction(db, async (tx) => {
    let moved = 0;
    // Always in the same order, so two moves saved together cannot block each other.
    for (const id of [...new Set(input.item_ids)].sort()) {
      const item = await lockItem(tx, who, id);
      if (item.status === "ARCHIVED") throw conflict("item_archived", `${item.name} is archived`);
      if (item.storage_location === input.to_location) continue;
      await tx.query(
        `INSERT INTO inventory_location_changes (org_id, item_id, to_location, change_date, person_responsible,
           reason, notes, created_by, created_by_name)
         VALUES ($1,$2,$3,COALESCE($4::date, CURRENT_DATE),$5,$6,$7,$8,$9)`,
        [who.orgId, id, input.to_location, input.change_date, input.person_responsible, input.reason, input.notes,
          who.userId, who.userName]);
      moved++;
    }
    return { moved };
  });
}

export const locationChanges = async (db: Pool, who: Identity) => (await db.query(
  `SELECT c.id, i.name AS item_name, c.from_location, c.to_location, c.quantity, c.change_date, c.person_responsible,
          c.reason, c.notes, c.created_by_name
     FROM inventory_location_changes c JOIN inventory_items i ON i.org_id = c.org_id AND i.id = c.item_id
    WHERE c.org_id = $1 ORDER BY c.seq DESC LIMIT 200`, [who.orgId])).rows;

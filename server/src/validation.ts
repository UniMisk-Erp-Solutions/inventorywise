import { z } from "zod";

export const MOVEMENT_TYPES = ["STOCK_IN", "ISSUE", "RETURN", "DAMAGED", "LOST", "ADJUSTMENT"] as const;
export const REQUEST_STATUSES = [
  "PENDING", "APPROVED", "REJECTED", "PARTIALLY_ISSUED", "ISSUED", "CLOSED", "CANCELLED",
] as const;

const MAX = 99_999_999_999;
const threeDecimals = (n: number) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-4;

const amount = z.number({ invalid_type_error: "Quantity must be a number" })
  .finite().max(MAX, "Quantity is too large").refine(threeDecimals, "Use at most 3 decimal places");
export const positive = amount.refine((n) => n > 0, "Quantity must be greater than zero");
export const zeroOrMore = amount.refine((n) => n >= 0, "Quantity cannot be negative");
export const signed = amount.refine((n) => n !== 0 && n >= -MAX, "Adjustment cannot be zero");

export const text = (max = 200) =>
  z.string().trim().max(max).nullish().transform((value) => value || null);
export const required = (label: string, max = 200) =>
  z.string({ required_error: `${label} is required` }).trim().min(1, `${label} is required`).max(max);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the date format YYYY-MM-DD")
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
  }, "Date is not valid");
const optionalDate = z.union([date, z.literal(""), z.null()]).optional().transform((v) => v || null);

export const uuid = z.string().uuid("Invalid id");

/** Kept as text: leading zeros matter. Printable characters only, as scanners type them. */
export const barcode = z.string({ required_error: "Barcode is required" }).trim()
  .min(1, "Barcode is required").max(100, "Barcode is too long")
  .regex(/^[ -~]*$/, "Barcode contains characters that are not allowed");
const optionalBarcode = z.union([z.literal("").transform(() => null), barcode, z.null()]).optional();

export interface ItemImage { data: Buffer; contentType: string }
/** Decided by the file's own first bytes, not by what the sender claims. */
function imageType(data: Buffer) {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}
const image = z.string().transform((value, context): ItemImage => {
  const data = Buffer.from(value, "base64");
  const contentType = imageType(data);
  if (!contentType) context.addIssue({ code: "custom", message: "Use a JPG, PNG or WebP picture" });
  else if (data.length > 2 * 1024 * 1024) context.addIssue({ code: "custom", message: "The picture is larger than 2 MB" });
  return { data, contentType: contentType ?? "" };
}).nullable().optional();

const itemFields = {
  image,
  barcode: optionalBarcode,
  notes: text(2000),
  name: required("Item name"),
  category: text(),
  description: text(2000),
  unit: required("Unit", 30),
  min_stock_level: zeroOrMore,
  project: text(),
};

export const createItem = z.object({
  ...itemFields,
  storage_location: text(),
  min_stock_level: zeroOrMore.default(0),
  opening_quantity: zeroOrMore.default(0),
  /** The box this item is inside. */
  parent_id: uuid.optional(),
}).strict();

// strict(): sending a quantity or location here is an error, never a silent overwrite.
export const updateItem = z.object(itemFields).partial().strict();

/** Items without a barcode get one; the others are left as they are. */
export const generateBarcodes = z.object({
  item_ids: z.array(uuid).min(1, "Choose an item").max(200, "Choose at most 200 items at a time"),
}).strict();

const details = {
  person_requesting: text(),
  handled_by: text(),
  project: text(),
  department: text(),
  location: text(),
  movement_date: optionalDate,
  reason: text(1000),
  notes: text(2000),
  operation_id: uuid.optional(),
};

// No RETURN here: stock only comes back against the request it went out on, so it cannot exceed what is out.
export const createMovement = z.discriminatedUnion("movement_type", [
  z.object({ movement_type: z.literal("STOCK_IN"), item_id: uuid, quantity: positive, reference: text(), ...details }).strict(),
  z.object({ movement_type: z.literal("DAMAGED"), item_id: uuid, quantity: positive, ...details, reason: required("Reason", 1000) }).strict(),
  z.object({ movement_type: z.literal("LOST"), item_id: uuid, quantity: positive, ...details, reason: required("Reason", 1000) }).strict(),
  z.object({ movement_type: z.literal("ADJUSTMENT"), item_id: uuid, quantity: signed, ...details, reason: required("Reason", 1000) }).strict(),
]);

/** OUTSIDE leaves the office; OFFICE stays in it, so the place is needed. */
const issueType = z.enum(["OUTSIDE", "OFFICE"]).default("OUTSIDE");
const officeNeedsLocation = (value: { issue_type: string; location: string | null }, context: z.RefinementCtx) => {
  if (value.issue_type === "OFFICE" && !value.location) {
    context.addIssue({ code: "custom", path: ["location"], message: "Say where in the office it will be used" });
  }
};

export const createRequest = z.object({
  issue_type: issueType,
  item_id: uuid,
  requested_quantity: positive,
  person_requesting: required("Person requesting"),
  project: text(),
  department: text(),
  location: text(),
  required_date: optionalDate,
  reason: text(1000),
  notes: text(2000),
}).strict().superRefine(officeNeedsLocation);

export const approveRequest = z.object({
  approved_quantity: positive.optional(),
  approval_notes: text(2000),
}).strict();
export const rejectRequest = z.object({ approval_notes: text(2000) }).strict();

export const requestMovement = z.object({
  quantity: positive,
  handled_by: text(),
  movement_date: optionalDate,
  reason: text(1000),
  notes: text(2000),
  operation_id: uuid.optional(),
}).strict();

export const issueItem = z.object({
  quantity: positive,
  ...details,
  issue_type: issueType,
  person_requesting: required("Person requesting"),
}).strict().superRefine(officeNeedsLocation).superRefine((value, context) => {
  if (value.issue_type === "OUTSIDE" && !value.reason) {
    context.addIssue({ code: "custom", path: ["reason"], message: "Reason is required" });
  }
});

/** Stock handed to people for good: one line per person, all saved together or not at all. */
export const givePermanently = z.object({
  people: z.array(z.object({ person: required("Person"), quantity: positive }).strict())
    .min(1, "Add at least one person").max(100, "Give to at most 100 people at a time")
    .refine((people) => new Set(people.map((p) => p.person.toLowerCase())).size === people.length, "A person is listed twice"),
  movement_date: optionalDate,
  notes: text(2000),
  operation_id: uuid.optional(),
}).strict();

export const changeLocation = z.object({
  to_location: required("New location"),
  change_date: optionalDate,
  person_responsible: required("Person responsible"),
  reason: required("Reason", 1000),
  notes: text(2000),
  operation_id: uuid.optional(),
}).strict();

// Products of the old pages, copied into the register. The row is kept whole, so a rejected barcode or price is not lost.
export const importProducts = z.object({
  products: z.array(z.object({
    source_id: uuid,
    name: z.string().max(200),
    sku: text(100),
    barcode: text(200),
    category: text(),
    unit: text(30),
    quantity: z.number().finite().max(MAX),
    min_stock_level: z.number().finite().max(MAX),
    storage_location: text(),
    cost_price: z.number().finite().nullish(),
    selling_price: z.number().finite().nullish(),
    notes: text(1000),
  }).strict()).min(1, "There is nothing to copy").max(200, "Send at most 200 products at a time"),
}).strict();

const paging = {
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  page_size: z.coerce.number().int().min(1).max(200).default(50),
};

export const itemQuery = z.object({
  search: z.string().trim().max(200).optional(),
  category: z.string().max(200).optional(),
  location: z.string().max(200).optional(),
  stock_status: z.enum(["IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK"]).optional(),
  status: z.enum(["ACTIVE", "ARCHIVED"]).default("ACTIVE"),
  top: z.literal("1").optional(),
  ...paging,
});

export const movementQuery = z.object({
  item_id: uuid.optional(),
  movement_type: z.enum(MOVEMENT_TYPES).optional(),
  issue_type: z.enum(["OUTSIDE", "OFFICE", "PERMANENT"]).optional(),
  from: date.optional(),
  to: date.optional(),
  ...paging,
});

export const requestQuery = z.object({
  status: z.enum(REQUEST_STATUSES).optional(),
  item_id: uuid.optional(),
  ...paging,
});

export const reportQuery = z.object({ from: date.optional(), to: date.optional() });

export type CreateItem = z.output<typeof createItem>;
export type UpdateItem = z.output<typeof updateItem>;
export type ImportProducts = z.output<typeof importProducts>;
export type CreateMovement = z.output<typeof createMovement>;
export type CreateRequest = z.output<typeof createRequest>;
export type IssueItem = z.output<typeof issueItem>;
export type GivePermanently = z.output<typeof givePermanently>;
export type ChangeLocation = z.output<typeof changeLocation>;
export type RequestMovement = z.output<typeof requestMovement>;

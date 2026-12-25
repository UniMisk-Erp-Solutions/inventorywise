import JsBarcode from "jsbarcode";

export const A4 = { width: 210, height: 297 };
/** Blank bars that a scanner needs on each side. */
const QUIET = 10;
/** Millimetres. Thinner bars than this often do not scan from an office printer. */
export const THINNEST_BAR = 0.19;
export const MOST_LABELS = 2000;

/** Sizes in millimetres. The block of labels is centred on the page, then moved by `right` and `down`. */
export interface Sheet {
  columns: number; rows: number; width: number; height: number;
  gapX: number; gapY: number; right: number; down: number;
}

const sheet = (columns: number, rows: number, width: number, height: number, gapX = 0): Sheet =>
  ({ columns, rows, width, height, gapX, gapY: 0, right: 0, down: 0 });
/** The first is the usual one: it stays clear of the page edges, where office printers cannot print. */
export const SHEETS: Sheet[] = [
  sheet(3, 7, 63.5, 38.1, 2.5), sheet(3, 8, 70, 37), sheet(2, 7, 99.1, 38.1, 2.5),
  sheet(4, 10, 48.5, 25.4), sheet(5, 13, 38.1, 21.2, 2.5),
];

export const perSheet = (s: Sheet) => s.columns * s.rows;
const MEASURED = /^(m|mm|cm|met(re|er)s?|ft|feet|foot|inch(es)?|kgs?|g|grams?|l|ml|lit(re|er)s?)$/i;
/** One sticker for each piece available. Measured stock, such as metres, and empty stock get one for the shelf. */
export const stockCopies = (available: number, unit: string) =>
  (MEASURED.test(unit.trim()) || !Number.isInteger(available) ? 1 : Math.max(available, 1));

/**
 * How many of each label to print. Null means "fill the page": those labels share the stickers
 * left on the last page evenly, with at least one each.
 */
export function shareCopies(wanted: (number | null)[], used: number, size: number): number[] {
  const automatic = wanted.filter((copies) => copies === null).length;
  if (!automatic) return wanted.map((copies) => copies ?? 0);
  const fixed = used + wanted.reduce<number>((sum, copies) => sum + (copies ?? 0), 0);
  const free = Math.ceil((fixed + automatic) / size) * size - fixed;
  let index = 0;
  return wanted.map((copies) => copies ?? Math.floor(free / automatic) + (index++ < free % automatic ? 1 : 0));
}

export const margins = (s: Sheet) => ({
  left: (A4.width - s.columns * s.width - (s.columns - 1) * s.gapX) / 2 + s.right,
  top: (A4.height - s.rows * s.height - (s.rows - 1) * s.gapY) / 2 + s.down,
});

/** What is wrong with these sizes, or null when they can be printed. */
export function sheetProblem(s: Sheet): string | null {
  if (Object.values(s).some((value) => !Number.isFinite(value))) return "Fill in every size with a number.";
  if (![s.columns, s.rows].every((n) => Number.isInteger(n) && n >= 1 && n <= 30)) return "Columns and rows must be whole numbers from 1 to 30.";
  if (s.width < 25 || s.height < 15) return "Labels must be at least 25 mm wide and 15 mm high.";
  if (s.gapX < 0 || s.gapY < 0) return "Gaps cannot be negative.";
  const { left, top } = margins(s);
  const centred = margins({ ...s, right: 0, down: 0 });
  if (centred.left < -0.01 || centred.top < -0.01) return "These labels do not fit on an A4 page. Use fewer or smaller labels.";
  if (Math.abs(s.right) > centred.left + 5 || Math.abs(s.down) > centred.top + 5) return "The labels are moved too far off the page.";
  return Number.isFinite(left + top) ? null : "Fill in every size with a number.";
}

/** Code 128 as one character per bar width: "1" is black. Any scanner returns exactly `text`. */
export function encode(text: string): string {
  const target: { encodings?: { data: string }[] } = {};
  JsBarcode(target, text, { format: "CODE128" });
  return (target.encodings ?? []).map((part) => part.data).join("");
}

/** The black bars as an SVG path, one unit per bar width and one unit high, with its quiet zones. */
export function barcodePath(text: string) {
  const bars = encode(text);
  const path = Array.from(bars.matchAll(/1+/g), (run) => `M${run.index! + QUIET} 0h${run[0].length}v1h-${run[0].length}z`).join("");
  return { path, units: bars.length + 2 * QUIET };
}

/** Millimetres per bar on a label this wide. */
export const barWidth = (units: number, labelWidth: number) => Math.min((labelWidth - 2) / units, 0.5);

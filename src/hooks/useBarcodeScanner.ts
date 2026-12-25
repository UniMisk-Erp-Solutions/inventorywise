import { createContext, useContext, useEffect, useRef } from "react";
import type { InventoryItem } from "@/lib/inventoryApi";

export interface Scan { id: number; barcode: string; item?: Pick<InventoryItem, "id" | "name">; outcome: string }

interface ScanContextValue {
  /** Looks a barcode up and opens the popup. */
  lookUp: (barcode: string) => void;
  /** Barcode being looked up, or the last one. */
  barcode: string;
  isPending: boolean;
  error: Error | null;
  reset: () => void;
  recent: Scan[];
}

export const ScanContext = createContext<ScanContextValue | null>(null);

export function useScan() {
  const context = useContext(ScanContext);
  if (!context) throw new Error("useScan must be used within a ScanProvider");
  return context;
}

type TextField = HTMLInputElement | HTMLTextAreaElement;
const NOT_TEXT = ["button", "checkbox", "radio", "submit", "reset", "file", "range", "color"];
const textField = (target: EventTarget | null): TextField | null =>
  target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && !NOT_TEXT.includes(target.type)) ? target : null;

/** Sets a field so that React notices, as if the person had typed it. */
function setField(field: TextField, value: string) {
  if (field.value === value) return;
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

// A scanner types every few milliseconds and ends with Enter; people are far slower.
const MAX_GAP = 100;
const MAX_AVERAGE_GAP = 50;
const MIN_LENGTH = 3;

/**
 * Recognises a USB scanner by its speed anywhere on this app's pages, whatever has focus.
 * `canOpen` says whether a scan may open the popup; while a form is open the scan stays in the form.
 */
export function useScannerKeys(enabled: boolean, canOpen: () => boolean, onScan: (barcode: string) => void) {
  const latest = useRef({ canOpen, onScan });
  latest.current = { canOpen, onScan };

  useEffect(() => {
    if (!enabled) return;
    let code = "";
    let started = 0;
    let last = 0;
    let target: EventTarget | null = null;
    let before = "";

    const onKeyDown = (e: KeyboardEvent) => {
      // Browser autofill sends events without a key.
      if (!e.key || e.key === "Shift" || e.key === "CapsLock") return;
      const swallow = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      const following = code !== "" && e.target === target && e.timeStamp - last <= MAX_GAP;

      if (e.key === "Enter") {
        const scanned = following && code.length >= MIN_LENGTH && (last - started) / (code.length - 1) <= MAX_AVERAGE_GAP;
        const barcode = code.trim();
        code = "";
        if (!scanned || !barcode) return;
        const field = textField(e.target);
        if (latest.current.canOpen()) {
          swallow();
          // Take the scanned characters back out of whatever field they landed in.
          if (field) setField(field, before);
          latest.current.onScan(barcode);
        } else if (!field) {
          swallow(); // Never press a button in an open dialog.
        } else if (field.dataset.scan === "barcode") {
          swallow();
          setField(field, barcode);
        } else if (field.inputMode === "decimal" || field.type === "number" || field.type === "date") {
          swallow(); // A barcode is never a quantity or a date.
          setField(field, before);
        }
        return;
      }

      if (e.key.length !== 1 || e.ctrlKey || e.altKey || e.metaKey || e.repeat || e.isComposing) { code = ""; return; }
      if (!following) {
        code = "";
        started = e.timeStamp;
        target = e.target;
        before = textField(e.target)?.value ?? "";
      }
      code += e.key;
      last = e.timeStamp;
      // Outside a text field, keep the characters from changing a focused dropdown or pressing a button.
      const element = e.target instanceof HTMLElement ? e.target : null;
      if (element && !textField(element) && !element.isContentEditable
        && (code.length > 1 || (e.key !== " " && element.closest("button[role=combobox]")))) swallow();
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [enabled]);
}

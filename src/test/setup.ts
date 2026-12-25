import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(cleanup);

// Browser features that jsdom lacks and Radix UI needs.
globalThis.ResizeObserver = class {
  observe() { /* not needed */ }
  unobserve() { /* not needed */ }
  disconnect() { /* not needed */ }
};
Element.prototype.scrollIntoView = () => undefined;
Element.prototype.hasPointerCapture = () => false;

import { expect, it } from "vitest";
import { readPeople } from "@/components/inventory/GivePermanentlyDialog";

it("reads names, with an own quantity after a comma", () => {
  expect(readPeople("Asha\n\n Yash, 3 \nRao, A\n", "2")).toEqual([
    { person: "Asha", quantity: 2 }, { person: "Yash", quantity: 3 }, { person: "Rao, A", quantity: 2 },
  ]);
  expect(readPeople("Asha", "0")).toEqual([{ person: "Asha", quantity: 0 }]);
});

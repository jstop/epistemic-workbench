// node web/frontend/tests/practice.mjs from the Workbench checkout.
import { suggest } from "../src/practice.js";

const reading = {
  steps: ["context", "distance", "time", "grade"].map(claim => ({ claim, heading: claim })),
  compare: ["distance", "time", "grade"],
  cases: [["a", "b", "b"], ["b", "b", "a"]].map((row, i) => ({
    cells: row.map(result => ({ result, why: "Synthetic contrast." })), label: "route " + i,
  })),
};
const input = { reading, selected: [0, 1], focus: "distance" };
function check(values, ids, first, focus = input.focus) {
  const result = suggest({ ...input, focus }, values);
  if (result.first !== first || result.matches.join() !== ids.join()) {
    throw Error("Unexpected match " + JSON.stringify(result));
  }
  if ((first !== "context") !== result.why.includes("Synthetic contrast.")) throw Error("Wrong contrast");
}
check(["a", "b"], ["distance"], "time");
check(["b", "b"], ["time"], "distance");
check(["b", "a"], ["grade"], "distance");
check(["a", "a"], [], "context");
check(["b", null], ["time", "grade"], "context");
check(["a", null], ["distance"], "context");
check([null, null], reading.compare, "context");
check(["a", "b"], ["distance"], "time", null);
console.log("Practice suggestions verified on complete, partial, ambiguous and unmatched responses.");

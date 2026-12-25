// The authority's form, field by field, in the order the portal asks. What we do not know is said to be not known, never guessed.
import { CLASSES, HAZARDS } from "./facts.ts";

export default function report({ steps, input, person }: any) {
  const r = steps.t[0].r, n = (x: unknown) => String(x), unknown = "NOT KNOWN YET";
  const answered = r.all.length - r.unanswered.length;
  const fields: [string, string][] = [
    ["1. Business", "Larkfold Pantry"], ["2. Contact for this report", `${person?.name ?? "The recall desk"}, recalls@larkfold.example`], ["3. Product", `${r.product} (${r.sku})`], ["4. Batch or lot", r.batch],
    ["5. Class of recall", `Class ${r.cls}`], ["6. Hazard", HAZARDS[r.hazard]?.name ?? unknown], ["7. What was found and how", String(input.found ?? "").trim() || unknown], ["8. Illness or injury reported", r.ill ? "Yes" : "None reported to us"],
    ["9. Units made", r.made ? n(r.made) : unknown], ["10. Units sent out", n(r.shipped)], ["11. Units held in our own warehouse", r.stock ? n(r.stock) : unknown], ["12. Units not accounted for", r.stock ? n(r.missing) : unknown],
    ["13. Businesses that received it", n(r.shops)], ["14. Consumers who bought it from us direct", n(r.web)], ["15. Told so far", `${r.all.length - r.untold} of ${r.all.length}`], ["16. Answered so far", `${answered} of ${r.all.length}`],
    ["17. Held, sold and destroyed by those who answered", `${r.held} held, ${r.sold} sold, ${r.wasted} destroyed`], ["18. Off sale in our own shop", r.stopped ? "Yes" : "No"], ["19. Cause", String(input.cause ?? "").trim() || unknown], ["20. What is done so that it does not happen again", String(input.measures ?? "").trim() || unknown],
  ];
  const missing = fields.filter(([, v]) => v === unknown).map(([k]) => k), text = `Report to the National Food Safety Office\nRecall ${r.batch}, as it stood at ${r.now}\nTo be filed by ${r.report_due}\n\n${fields.map(([k, v]) => `${k}\n${v}`).join("\n\n")}\n`;
  return { text, missing, sheet: `Report ${r.now.slice(0, 16).replace(":", "")}.txt`, tags: [...new Set([...r.report_tags, "report_ready"])], mail: `The report on recall ${r.batch} is ready to be typed into the authority's portal. The portal has no way in for us, so a person has to file it.\n\nFile it by ${r.report_due}. Then tell the recall desk the reference the portal gives you.\n${missing.length ? `\nStill not known: ${missing.join("; ")}. File on time all the same and say so on the form; the portal takes additions later.\n` : ""}\n${text}` };
}

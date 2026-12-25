// Whom this go is for, and who cannot be told by anything we have. Texts go to everybody for class 1, and otherwise only to whoever has no e-mail address, and not at night.
import { awake } from "./words.ts";

export default function whom({ steps, input }: any) {
  const r = steps.t[0].r, all = r.all.filter((c: any) => c.kind === input.who), wants = (c: any) => (r.cls === 1 || c.no_mail) && !c.no_phone && !c.texted && !c.answered;
  const night = input.by === "text" && r.cls !== 1 && !awake(r.now), to = input.by === "mail" ? all.filter((c: any) => !c.mailed && !c.no_mail) : night ? [] : all.filter(wants);
  const missed = all.filter((c: any) => !c.told && !c.handed && c.no_mail && c.no_phone);
  return {
    to, night, missed: missed.map((c: any) => ({ ...c, tags: [...c.tags, "handed_over"] })), names: missed.map((c: any) => `${c.name}, shipment ${c.shipment}`), say: missed.length > 0,
    then: input.by === "mail" && all.some(wants) ? "Now run tell again for the same people with by: text." : "",
    post: `Recall ${r.batch}\nThese could not be told: NetSuite has neither an e-mail address nor a number for them. A person has to reach them today: ${missed.map((c: any) => `${c.name} (shipment ${c.shipment}, ${c.units} units)`).join(", ")}.`,
  };
}

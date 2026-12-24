// A knowledge base opened from the Library, with no agent around it. The page itself is the one an agent's step opens.
import { where } from "../lib/route.ts";
import { Base as Whole } from "../steps/Base.tsx";
export default function Base() { const name = where.use((s) => s.route.part.base ?? ""); return <Whole key={name} name={name} home={{ to: "/library?show=knowledge", says: "Knowledge" }} />; }

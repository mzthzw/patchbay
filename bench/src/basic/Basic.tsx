// The basic face of an agent. One page is open at a time; which one is in the address.
import { useEffect, useRef, type ReactNode } from "react";
import { unlaid } from "../../../src/basic/missing.ts";
import { isPage, type PageId } from "../../../src/basic/pages.ts";
import { Slow } from "../app/Pages.tsx";
import { where } from "../lib/route.ts";
import { Link } from "../ui/Link.tsx";
import { First } from "./First.tsx";
import { useSaid, type Said } from "./known.ts";
import { MayDo } from "./MayDo.tsx";
import { SigningIn } from "./SigningIn.tsx";
import { TakeAway } from "./TakeAway.tsx";
import { TheJob } from "./TheJob.tsx";
import { onView } from "./text.ts";
import { TryIt } from "./TryIt.tsx";
import "./basic.css";

const PAGE: Record<PageId, (p: { said: Said }) => ReactNode> = { job: TheJob, "sign-in": SigningIn, "may-do": MayDo, try: TryIt, take: TakeAway };

export default function Basic() {
  const page = where.use((w) => w.route.part.page) ?? "job", name = where.use((w) => w.route.agent), said = useSaid(), box = useRef<HTMLDivElement>(null);
  useEffect(() => { onView(said, isPage(page) ? page : "job", box.current); return () => onView(null, "job", null); }, [said, page]);
  if (!isPage(page)) return <div className="basic"><h1>Nothing at this address</h1><p className="basic-lead"><Link className="text" to={`/a/${encodeURIComponent(name)}/basic/job`}>Go to the job</Link></p></div>;
  if (!said) return <div className="basic"><Slow /></div>;
  if (unlaid(said.b)) return <div className="basic"><First key={said.b.name} b={said.b} /></div>;
  const Page = PAGE[page];
  return <div ref={box} className="basic" data-basic={page}><Page said={said} /></div>;
}

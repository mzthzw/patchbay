// The five pages of the basic face, in the place where Advanced has its steps.
import { useLayoutEffect, useRef } from "react";
import { PAGES } from "../../../src/basic/pages.ts";
import { calm } from "../lib/shown.ts";
import type { Route } from "../lib/route.ts";
import { Here } from "../ui/Here.tsx";
import { Link } from "../ui/Link.tsx";
import "./basic.css";

export function Strip({ route }: { route: Route }) {
  const on = route.part.page ?? "job", row = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => { const box = row.current, at = box?.querySelector<HTMLElement>("[aria-current]"); if (box && at && box.scrollWidth > box.clientWidth + 2) box.scrollTo({ left: at.offsetLeft + at.offsetWidth / 2 - box.clientWidth / 2, behavior: calm() ? "instant" : "smooth" }); }, [on]);
  return <nav className="strip" aria-label="Pages of this agent"><ul ref={row}>{PAGES.map((p) => <li key={p.id}><Link to={`/a/${encodeURIComponent(route.agent)}/basic/${p.id}`} aria-current={p.id === on ? "step" : undefined} title={p.says}>{p.name}</Link></li>)}<Here at={on} /></ul></nav>;
}

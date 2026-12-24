import { data } from "../data/state.ts";
import { guideAt } from "../lib/route.ts";
import { Link } from "../ui/Link.tsx";
export default function Home() {
  const agents = data.use((s) => s.agents);
  return <><h1>Home</h1><ul className="rows">{agents?.map((a) => <li key={a.name}><Link className="row" to={guideAt(a.name)} ><b data-share-box="" data-share={`agent:${a.name}`}>{a.title}</b><span>{a.job}</span></Link></li>)}</ul></>;
}

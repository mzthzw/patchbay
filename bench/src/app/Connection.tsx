import { useRef } from "react";
import { data, platform } from "../data/state.ts";
import { where } from "../lib/route.ts";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Slow } from "./Pages.tsx";
import { SignIn } from "./SignIn.tsx";

/** One platform: as whom it is signed in to, with which rights and until when, and how to sign in. */
export default function Connection() {
  const id = where.use((s) => s.route.part.platform ?? ""), ready = data.use((s) => !!s.platforms), known = platform(id), head = useRef<HTMLHeadingElement>(null);
  if (!known) return ready ? <><h1>No platform called “{id}”</h1><p className="lead">It may have another name in the library.</p><Link className="button" to="/connections">All connections</Link></> : <><h1 className="sr">Connection</h1><Slow /></>;
  return <><div className="place-top"><div className="named named-big"><span data-share={id}><Mark logo={known.logo} name={known.name} size={40} beside /></span><div><h1 ref={head} tabIndex={-1}>{known.name}</h1><p className="place-says">For reading how your {known.name} is set up and for trying agents on it. None of it goes into what is written out.</p></div></div><Link className="button button-2" to="/connections">All connections</Link></div>
    <SignIn platform={id} level={2} onDone={() => head.current?.focus()} /></>;
}

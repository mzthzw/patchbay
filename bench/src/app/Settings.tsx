import { useEffect, useState } from "react";
import { Switch } from "../ui/Choice.tsx";
import { Failed } from "../ui/Parts.tsx";
import { many } from "../lib/words.ts";
import { from, type Settings as All } from "./api.ts";
import { Slow } from "./Pages.tsx";
import { again as playAgain, want, wanted } from "./start/sound.ts";

const MODEL: Record<string, string> = { anthropic: "Anthropic", bedrock: "Amazon Bedrock", foundry: "Microsoft Foundry", vertex: "Google Vertex AI", openai: "OpenAI" }, STATE = { ready: "Ready", "not signed in": "Not signed in", "not looked": "Not looked at yet" } as const;
/** What the company has said for all the agents made here. */
export default function Settings() {
  const [got, set] = useState<All | null>(null), [bad, setBad] = useState(""), [n, again] = useState(0), [loud, setLoud] = useState(wanted); useEffect(() => { let on = true; from.settings().then((s) => { if (on) { set(s); setBad(""); } }, (e: Error) => on && setBad(e.message)); return () => { on = false; }; }, [n]);
  return <><div className="place-top"><div><h1>Settings</h1><p className="place-says">What every agent made here starts from.</p></div></div>
    {!got ? bad ? <Failed says={bad} again={() => again(n + 1)} /> : <Slow /> : <dl className="facts"><div><dt>Company</dt><dd>{got.house.title}</dd></div><div><dt>Models</dt><dd>{got.models.map((m) => <span key={m.through}>{MODEL[m.through] ?? m.through}<small>{m.says ?? STATE[m.state]}</small></span>)}</dd></div><div><dt>People</dt><dd>{many(got.people.length, "person", "people")}<small>{got.groups.map((g) => g.id).join(", ")}</small></dd></div>
      <div><dt>Opening</dt><dd><Switch on={loud} set={(on) => { setLoud(on); want(on); }} label="Sound" says="Sound" /><button type="button" className="text" onClick={playAgain}>Play it again</button></dd></div></dl>}</>;
}

// Every screen of the application, one line each, in the order they stand from left to right: a move to a later one goes
// that way. The address, the main places, the steps of an agent and what is loaded ahead all come from this list.
import type { ComponentType, RefObject } from "react";
import type { StepId } from "../../../src/server/api.ts";

/** What a screen's file gives as its default export. `scroller`: the box it is scrolled in. */
export type View = ComponentType<{ scroller: RefObject<HTMLDivElement | null> }>;
export type Step = StepId | "guards" | "outputs";
export type Place = "home" | "agents" | "library" | "connections" | "settings";
export interface Screen {
  id: string;
  /** ":agent" and the like stand for any part. The more exact line wins. */
  path: string;
  name: string;
  /** board: on the left, with the agent's board beside it. whole: the full width under the bars. own: the same, and it scrolls inside itself. */
  room: "board" | "whole" | "own";
  load: () => Promise<{ default: View }>;
  /** The main place it belongs to. `main`: it is that place's first page. */
  place?: Place; main?: true;
  step?: Step;
}

const DEV = typeof document !== "undefined" && import.meta.env.DEV;
export const SCREENS: Screen[] = [
  { id: "home", path: "/", name: "Home", place: "home", main: true, room: "own", load: () => import("./Home.tsx") },
  { id: "agents", path: "/agents", name: "Agents", place: "agents", main: true, room: "whole", load: () => import("./Agents.tsx") },
  { id: "begin", path: "/begin", name: "First time here", room: "board", load: () => import("./Begin.tsx") },
  { id: "new", path: "/new", name: "New agent", room: "whole", load: () => import("../reading/New.tsx") },
  { id: "reading", path: "/new/:reading", name: "Reading", room: "own", load: () => import("../reading/Reading.tsx") },
  { id: "agent", path: "/a/:agent", name: "Agent", place: "agents", room: "whole", load: () => import("./One.tsx") },
  { id: "basic", path: "/a/:agent/basic", name: "Basic", place: "agents", room: "whole", load: () => import("../basic/Basic.tsx") },
  { id: "basic-page", path: "/a/:agent/basic/:page", name: "Basic", place: "agents", room: "whole", load: () => import("../basic/Basic.tsx") },
  { id: "guide", path: "/a/:agent/guide", name: "Guide", place: "agents", room: "board", load: () => import("../steps/Guide.tsx") },
  { id: "job", path: "/a/:agent/job", name: "Job", step: "job", place: "agents", room: "board", load: () => import("../steps/Job.tsx") },
  { id: "platforms", path: "/a/:agent/platforms", name: "Platforms", step: "platforms", place: "agents", room: "board", load: () => import("../steps/Platforms.tsx") },
  { id: "actions", path: "/a/:agent/actions", name: "Actions", step: "actions", place: "agents", room: "board", load: () => import("../steps/Actions.tsx") },
  { id: "connect", path: "/a/:agent/connect", name: "Connect", step: "connect", place: "agents", room: "board", load: () => import("../steps/Connect.tsx") },
  { id: "knowledge", path: "/a/:agent/knowledge", name: "Knowledge", step: "knowledge", place: "agents", room: "board", load: () => import("../steps/Knowledge.tsx") },
  { id: "rules", path: "/a/:agent/rules", name: "Rules", step: "rules", place: "agents", room: "board", load: () => import("../steps/Rules.tsx") },
  { id: "front", path: "/a/:agent/front", name: "Front end", step: "front", place: "agents", room: "board", load: () => import("../steps/Front.tsx") },
  { id: "host", path: "/a/:agent/host", name: "Host", step: "host", place: "agents", room: "board", load: () => import("../steps/Host.tsx") },
  { id: "guards", path: "/a/:agent/guards", name: "Guardrails", step: "guards", place: "agents", room: "own", load: () => import("../guardrails/Guards.tsx") },
  { id: "flow", path: "/a/:agent/flow", name: "Flow", step: "flow", place: "agents", room: "whole", load: () => import("./flow/Flow.tsx") },
  { id: "try", path: "/a/:agent/try", name: "Try", step: "try", place: "agents", room: "board", load: () => import("../steps/Try.tsx") },
  { id: "outputs", path: "/a/:agent/outputs", name: "Outputs", step: "outputs", place: "agents", room: "own", load: () => import("../outputs/Outputs.tsx") },
  { id: "library", path: "/library", name: "Library", place: "library", main: true, room: "whole", load: () => import("./Library.tsx") },
  { id: "platform", path: "/library/:platform", name: "Platform", place: "library", room: "whole", load: () => import("./Platform.tsx") },
  { id: "base", path: "/library/knowledge/:base", name: "Knowledge base", place: "library", room: "whole", load: () => import("./Base.tsx") },
  { id: "book", path: "/library/rules/:book", name: "Rule book", place: "library", room: "whole", load: () => import("./Book.tsx") },
  { id: "connections", path: "/connections", name: "Connections", place: "connections", main: true, room: "whole", load: () => import("./Connections.tsx") },
  { id: "connection", path: "/connections/:platform", name: "Connection", place: "connections", room: "whole", load: () => import("./Connection.tsx") },
  { id: "settings", path: "/settings", name: "Settings", place: "settings", main: true, room: "whole", load: () => import("./Settings.tsx") },
  ...(DEV ? [{ id: "kit", path: "/kit", name: "Kit", room: "whole", load: () => import("../ui/Kit.tsx") } satisfies Screen, { id: "path", path: "/path/:agent", name: "Path", room: "own", load: () => import("../path/PathView.tsx") } satisfies Screen] : []),
];
/** The first page of each main place that is built. */
export const PLACES = SCREENS.filter((s): s is Screen & { place: Place } => !!s.main);

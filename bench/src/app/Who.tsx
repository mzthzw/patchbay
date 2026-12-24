import { data } from "../data/state.ts";

/** An agent by its title. Where another one has the same title, its folder says which of them it is. */
export function Who({ name }: { name: string }) {
  const title = data.use((s) => s.agents?.find((a) => a.name === name)?.title), twin = data.use((s) => (s.agents?.filter((a) => a.title === title).length ?? 0) > 1);
  return <>{title ?? name}{title && twin && <span className="twin"> {name}</span>}</>;
}

// Gets what a tool has so far, and gives back what the later steps read as `steps.best`.
interface Lamp { title: string; totalInventory: number }

export default ({ steps }: { steps: { each: { lamps: { nodes: Lamp[] } }[] } }) => {
  const lamps = steps.each.flatMap((one) => one.lamps.nodes).sort((a, b) => b.totalInventory - a.totalInventory);
  return { title: lamps[0]?.title, left: lamps[0]?.totalInventory ?? 0 };
};

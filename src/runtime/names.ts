// Names the runtime keeps for its own tools. A blueprint's tools may not take them.
export const OWN = {
  reach: ["find_call", "read_call", "make_call"], memory: ["remember", "forget"], knowledge: ["look_up"], plan: ["plan_work"],
  team: (agent: string) => `ask_${agent.replaceAll("-", "_")}`,
} as const;

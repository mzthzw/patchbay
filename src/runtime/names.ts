// Names the runtime keeps for its own tools. A blueprint's tools may not take them.
export const OWN = {
  reach: ["find_call", "read_call", "make_call"], memory: ["remember", "forget"], knowledge: ["look_up"], hand: "hand_over", plan: ["plan_work"],
  /** The work goes to another of the team, and all of them at once. */
  pass: "pass_on", side: "ask_all",
  team: (agent: string) => `ask_${agent.replaceAll("-", "_")}`,
} as const;

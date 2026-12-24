// Settings that code holds to, where the engine or an output reads them from the filled-in agent (`full`). A setting that is
// told to the model, or that stands in a part the engine had already, needs no line here. Anything else is kept from people
// until it has one: a switch that does nothing is worse than none. test/options/list.test.ts looks for each in the source.
export const READ: string[] = [];

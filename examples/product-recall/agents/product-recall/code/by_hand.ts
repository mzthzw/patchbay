// What a person read off the production sheet. It says nothing of the other batches, and the register says so.
import { list, tagsOf } from "./facts.ts";
export default function byHand({ steps }: any) { return { tags: [...new Set([...tagsOf(list(steps.m?.tickets)[0]), "traced_back", "back_by_hand"])], not_looked_up: "Which other batches had these lots has not been looked up. Quality has to do that." }; }

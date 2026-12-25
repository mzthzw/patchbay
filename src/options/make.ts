// Short ways to write an option down, so that a list of hundreds can be read.
import type { Group, Kind, Option, Usual } from "./types.ts";

export const yes: Kind = { is: "yes/no" };
type Choice = [id: string, label: string, about?: string];
const choices = (of: Choice[]) => of.map(([id, label, about]) => ({ id, label, ...(about ? { about } : {}) }));
export const one = (...of: Choice[]): Kind => ({ is: "choice", of: choices(of) });
export const some = (...of: Choice[]): Kind => ({ is: "choice", many: true, of: choices(of) });
export const num = (least: number, most: number, unit?: string, step?: number): Kind => ({ is: "number", least, most, ...(unit ? { unit } : {}), ...(step ? { step } : {}) });
export const span = (least: string, most: string): Kind => ({ is: "span", least, most });
export const text = (like?: string, most?: number): Kind => ({ is: "text", ...(like ? { like } : {}), ...(most ? { most } : {}) });
export const long = (like?: string): Kind => ({ is: "text", long: true, ...(like ? { like } : {}) });
export const list = (of: Kind): Kind => ({ is: "list", of });
export const time: Kind = { is: "time" };
export const pick = (from: Extract<Kind, { is: "pick" }>["from"], many = false): Kind => ({ is: "pick", from, ...(many ? { many } : {}) });
export const rows = (fields: Record<string, [label: string, value: Kind, may?: "may be empty"]>): Kind => ({ is: "rows", fields: Object.fromEntries(Object.entries(fields).map(([k, [label, value, may]]) => [k, { label, value, ...(may ? { may: true as const } : {}) }])) });
/** The same with one line only. */
export const row = (fields: Record<string, [label: string, value: Kind, may?: "may be empty"]>): Kind => ({ ...rows(fields), single: true } as Kind);

/** The usual value and why; then, where something holds, another. The first that holds is taken. */
export const usual = (is: unknown, why: string, ...or: [when: string, is: unknown, why: string][]): Usual => ({ is, why, ...(or.length ? { or: or.map(([when, is, why]) => ({ when, is, why })) } : {}) });

type More = Omit<Partial<Option>, "id" | "group" | "label" | "about" | "value" | "usual" | "depth">;
/** Kept at its id unless `at` says otherwise: "answers.say-unsure" is answers.sayUnsure in the file. */
export const inGroup = (group: Group, part?: string) => (id: string, label: string, about: string, value: Kind, was: Usual, depth: 1 | 2 | 3, more: More = {}): Option => ({
  id: `${group}.${id}`, group, label, about, at: `${part ?? group}.${id.replace(/-(\w)/g, (_, c: string) => c.toUpperCase())}`, value, usual: was, depth, ...more,
});

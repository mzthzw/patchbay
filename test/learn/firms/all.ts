// The invented companies, each with the seed its wording is thrown with and the days the desk did otherwise.
import type { Firm } from "../companies.ts";
import { broadband } from "./broadband.ts";
import { builder } from "./builder.ts";
import { clinic } from "./clinic.ts";
import { lender } from "./lender.ts";
import { parcels } from "./parcels.ts";
import { tools } from "./tools.ts";

export const ALL: [Firm<any>, number, Record<number, string>][] = [[parcels, 11, { 9: "refunded", 31: "turned down" }], [clinic, 23, { 5: "not charged", 27: "charged" }], [lender, 37, { 14: "plan agreed", 30: "passed on" }], [builder, 41, { 8: "paid", 22: "queried", 47: "paid" }], [tools, 53, { 12: "deposit back", 29: "extra day taken" }], [broadband, 61, { 7: "Credit given", 33: "Leaving fee", 41: "Credit refused" }]];

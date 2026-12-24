// The papers of a parcel firm that does not exist: its refunds policy and the sheet its advisers work from.
import type { Line } from "../../../src/learn/types.ts";

const L = (at: string, words: string, kind: Line["kind"] = "text", more: Partial<Line> = {}): Line => ({ at, words, kind, ...more });
const paged = (pages: Line[][]) => pages.flatMap((p, i) => p.map((l) => ({ ...l, page: i + 1 })));

export const policy: Line[] = paged([
  [
    L("", "Refunds and claims", "title"), L("", "Larkmoor Parcels. Version 7, in force from 2 March 2026. Owner: Head of Customer Care."),
    L("1", "Who this is for", "heading"),
    L("1.1", "This policy is for everyone who answers customers about a parcel sent with Larkmoor Parcels, by phone, by chat or by email."),
    L("1.2", "It covers refunds of postage and claims for what was in a parcel. Customers on a business contract are covered by their contract. Pass them to the accounts team."),
    L("2", "Before you speak about a parcel", "heading"),
    L("2.1", "Take the tracking number and the postcode it was booked with. Say nothing about a parcel until both match."),
    L("2.2", "If the caller did not send the parcel, tell them only whether it has been delivered. Refunds and claims are agreed with the sender and nobody else."),
    L("3", "Late parcels", "heading"),
    L("3.1", "A parcel is late when it arrives after the last day of the delivery window shown at booking. The windows are:"),
    L("", "Service | Delivery window | Postage back when it is", "columns", { cells: ["Service", "Delivery window", "Postage back when it is"] }),
    L("3.1 row 1", "Next Day | The next working day | One working day late or more", "cells", { cells: ["Next Day", "The next working day", "One working day late or more"] }),
    L("3.1 row 2", "Two Day | Two working days | Two working days late or more", "cells", { cells: ["Two Day", "Two working days", "Two working days late or more"] }),
    L("3.1 row 3", "Standard | Three to five working days | More than five working days late", "cells", { cells: ["Standard", "Three to five working days", "More than five working days late"] }),
    L("3.2", "Refund the postage in full when a Next Day parcel arrives one working day late or more."),
  ],
  [
    L("3.3", "Refund the postage on a Standard parcel only when it arrives more than five working days late."),
    L("3.4", "A customer must ask for a refund within 14 days of the parcel being delivered. After that no refund is given."),
    L("3.5", "No refund is given where a road or a depot was closed by weather and a notice was on the website that day."),
    L("4", "Lost parcels", "heading"),
    L("4.1", "Treat a parcel as lost when it has not been scanned for ten working days."),
    L("4.2", "Before you open a claim, ask the depot to look for the parcel and give them two working days to answer."),
    L("4.3", "Pay the value declared at booking, up to £50 where no extra cover was bought."),
    L("5", "Damaged parcels", "heading"),
    L("5.1", "Ask the customer for a photograph of the damage and one of the packaging. No claim is paid without both."),
    L("5.2", "A claim for damage must reach us within seven days of delivery."),
    L("5.3", "Glass, china and live plants are carried at the sender's own risk. No claim is paid for them."),
  ],
  [
    L("6", "Who decides", "heading"),
    L("6.1", "An adviser may agree a refund or a claim of up to £100."),
    L("6.2", "Anything over £100 goes to a team leader, who answers within one working day."),
    L("6.3", "Anything over £500 needs a team leader and the claims manager, in that order."),
    L("7", "Paying the customer", "heading"),
    L("7.1", "Pay a refund to the card or the account the parcel was paid with, and to no other."),
    L("7.2", "Tell the customer the money takes three to five working days to arrive."),
    L("7.3", "Never take a card number over the phone, by chat or by email."),
    L("8", "Writing it down", "heading"),
    L("8.1", "Note every refund on the customer's record with one of these reasons:"),
    L("8.1 a", "Late", "item"), L("8.1 b", "Lost", "item"), L("8.1 c", "Damaged", "item"), L("8.1 d", "Our mistake", "item"),
    L("8.2", "If a customer says they want to complain, give them the complaints address and note that you did."),
  ],
]);

export const sheet: Line[] = paged([[
  L("", "Refund desk: the short version", "title"), L("", "Pinned up in the contact centre. Last changed 19 January 2026."),
  L("1", "Greet the customer and say sorry once. Do not blame the driver.", "item"),
  L("2", "Tracking number and postcode, before anything else.", "item"),
  L("3", "Look up the parcel in the tracker and read out the last scan.", "item"),
  L("4", "Late: check the service and how many working days. Lost: check the date of the last scan. Damaged: ask for photographs.", "item"),
  L("5", "Up to £100, do it yourself. Over £100, ask your team leader before you promise anything.", "item"),
  L("6", "Read the amount back and wait for a yes.", "item"),
  L("7", "Make the refund in Stripe from the first payment, never as a new one.", "item"),
  L("8", "Close the ticket in Zendesk with the reason.", "item"),
]]);

// What platforms send when something happens there: how each signs it, and how one call that holds several is taken apart.
/** In the words of each platform's own documentation; `from` in its facts says where. slack and stripe sign the time as well. */
export const SIGNED: Record<string, { header: string; encoding: "base64" | "hex"; before?: string; how?: "slack" | "stripe" }> = {
  xero: { header: "x-xero-signature", encoding: "base64" }, github: { header: "x-hub-signature-256", encoding: "hex", before: "sha256=" }, jira: { header: "x-hub-signature", encoding: "hex", before: "sha256=" }, shopify: { header: "x-shopify-hmac-sha256", encoding: "base64" },
  slack: { header: "x-slack-signature", encoding: "hex", how: "slack" }, stripe: { header: "stripe-signature", encoding: "hex", how: "stripe" },
};
/** Several events in one call, with a name to match the start by. */
export const SPLIT: Record<string, string> = { xero: '(body.events ?? []).map((e) => ({ name: `${e.eventCategory} ${e.eventType}d`, body: e }))' };

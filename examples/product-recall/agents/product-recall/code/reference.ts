export default function reference({ input }: any) { const reference = String(input.reference ?? "").trim().toUpperCase(); return { ok: /^NFSO-20\d\d-\d{5}$/.test(reference), reference }; }

// Goes through the steps of a tool over the answers that are there already, and says what is due next: which reads, and
// which writes with every value in them. The same steps can be gone through again and again, so nothing is kept in between.
// Written out into workflows and projects; what it does is what src/runtime/steps.ts does, and is tested against it.

/** An answer that is still to come was needed. */
class NotYet extends Error {}
/** A call was refused or failed, and the rest is not done. */
class Failed extends Error {}

/**
 * `tool`: the steps, as a function. `scope`: input, person, today, setting. `answers`: { "find": { got } or { why }, "each[0].write": … }.
 * Gives { steps, lost, due, writes, stop, failed, notes }: `lost` is what did not work where the rest went on. A write that hangs on an answer still to come is `open`, or has the part in ⟦ ⟧.
 */
async function walk(tool, scope, answers, calls) {
  const out = { steps: {}, due: [], writes: [], notes: [] }, PENDING = Symbol("pending");
  // Reading a step whose answer is not there stops whatever is being worked out from it, and only that.
  const open = (o) => new Proxy(o, { get: (t, k) => { if (t[k] === PENDING) throw new NotYet(String(k)); return t[k]; } });
  const wait = (work, then) => { try { return work(); } catch (e) { if (!(e instanceof NotYet)) throw e; return then(); } };
  /** Why a condition could not be told, where a sum in it had nothing to work with. */
  const unknown = (when) => { try { return when.why?.(); } catch { return undefined; } };
  const unsure = (name, when) => { const why = unknown(when); if (why) out.notes.push(`"${name}" was passed over, because ${why}. Say so.`); };
  const inside = (at, steps, mine, failed) => {
    const place = (name) => (at + name).replace(/\[\d+\]/g, ""), maybe = (name) => { for (const step of Object.keys(calls)) if ((step === place(name) || step.startsWith(`${place(name)}.`)) && calls[step].effect !== "read") out.writes.push({ at: at + name, step, open: true }); return PENDING; };
    return {
      /** What went wrong where the rest goes on, by step. */
      failed: open(failed),
      call(name, make, when, goesOn) {
        const path = at + name, step = place(name), had = answers[path];
        if (had) { if (!("why" in had)) return had.got; if (!goesOn || had.sign) throw new Failed(had.why); failed[name] = had.why; out.notes.push(`"${name}" did not work, and the rest went on without it: ${had.why} Say that this part is missing.`); return undefined; }
        const on = when ? wait(when, () => PENDING) : true;
        if (on === PENDING) return maybe(name);
        if (!on) { unsure(name, when); return undefined; }
        let given;
        // What cannot be worked out stops it, once what is still to be read before it is read.
        try { given = wait(() => tidy(make()), () => PENDING); } catch (e) { if (out.due.length) return maybe(name); throw e.lacks ? new Failed(`"${calls[step].title}" was not sent: ${e.message}.`) : e; }
        if (given === PENDING) return maybe(name);
        if (goesOn) failed[name] = PENDING;
        const later = /⟦[^⟧]*⟧/.test(JSON.stringify(given)), { effect, early } = calls[step];
        if (effect === "read") { if (!later && (!out.writes.length || early)) out.due.push({ at: path, step, given }); } else out.writes.push({ at: path, step, given, ...(later ? { later } : {}) });
        return PENDING;
      },
      async loop(name, source, most, each, when) {
        const on = when ? wait(when, () => PENDING) : true;
        if (on === PENDING) return maybe(name);
        if (!on) { unsure(name, when); return undefined; }
        const all = wait(() => list(source()), () => PENDING);
        if (all === PENDING) return maybe(name);
        const why = unknown(source); if (why) out.notes.push(`"${name}": ${why}. Say so.`);
        if (all.length > most) out.notes.push(`${name}: only the first ${most} of ${all.length} were taken, which is the most for one go. Say so.`);
        const rows = [];
        for (const [n, item] of all.slice(0, most).entries()) {
          const own = {}, inner = { ...steps }, lost = Object.create(failed), row = { set: (_, k, v) => { own[k] = v; inner[k] = v; return true; }, get: (_, k) => open(inner)[k], has: (_, k) => k in inner, getOwnPropertyDescriptor: (_, k) => (k in inner ? { value: undefined, configurable: true, enumerable: true } : undefined), ownKeys: () => Object.keys(inner) }, said = {};
          await each(item, new Proxy({}, row), inside(`${at}${name}[${n}].`, inner, said, lost));
          rows.push(open({ item, ...own, ...(Object.keys(lost).length ? { failed: { ...lost } } : {}), ...said }));
        }
        return rows;
      },
      /** True where there is no more to do here. */
      stop(when, text) {
        const on = wait(when, () => PENDING), why = on === false ? unknown(when) : undefined;
        if (on === true) mine.stop = text(); else if (why) mine.stop = `It went no further, because it cannot be told whether to stop here: ${why}. Tell the person that.`;
        return on === true || !!why;
      },
      async code(name, run, when) {
        try { return when && !when() ? undefined : await run(); } catch (e) { if (e instanceof NotYet) return PENDING; throw new Failed(`${name} could not work it out: ${e.message}`); }
      },
      /** A value that may still be to come, shown in words until it is there. */
      late: (work, words) => wait(work, () => `⟦${words}⟧`),
    };
  };
  const steps = {}, failed = {};
  out.steps = open(steps); out.lost = open(failed);
  try { await tool({ ...scope, steps: open(steps) }, inside("", steps, out, failed)); } catch (e) { if (e instanceof Failed) out.failed = e.message; else if (e instanceof NotYet) out.failed = `${e.message} is not there yet`; else out.failed = `It could not be worked out: ${e.message}`; }
  return out;
}

/** Without what came to nothing: a field left out is a field not sent. */
function tidy(v) {
  if (Array.isArray(v)) return v.map(tidy);
  if (typeof v !== "object" || v === null) return v;
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, tidy(x)]));
}

/** Whether what somebody said yes to is what would be written now. A part that was still to come may be anything. */
function fits(shown, now) {
  if (typeof shown === "string" && /⟦[^⟧]*⟧/.test(shown)) return /^⟦[^⟧]*⟧$/.test(shown) || (typeof now === "string" && new RegExp(`^${shown.split(/⟦[^⟧]*⟧/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s\\S]*")}$`).test(now));
  if (Array.isArray(shown)) return Array.isArray(now) && now.length === shown.length && shown.every((x, i) => fits(x, now[i]));
  if (typeof shown === "object" && shown !== null) return typeof now === "object" && now !== null && !Array.isArray(now) && Object.keys(now).every((k) => Object.hasOwn(shown, k)) && Object.entries(shown).every(([k, v]) => fits(v, now[k]) || (now[k] === undefined && /⟦[^⟧]*⟧/.test(JSON.stringify(v))));
  return Object.is(shown, now);
}

/** A key a platform knows a second sending by: the same for the same words, in the shape it takes. */
function keyFor(words, { like, starts = "", most } = {}) {
  let [a, b, c, d] = [1779033703, 3144134277, 1013904242, 2773480762];
  for (const ch of words) { const k = ch.codePointAt(0); a = b ^ Math.imul(a ^ k, 597399067); b = c ^ Math.imul(b ^ k, 2869860233); c = d ^ Math.imul(c ^ k, 951274213); d = a ^ Math.imul(d ^ k, 2716044179); }
  a = Math.imul(c ^ (a >>> 18), 597399067); b = Math.imul(d ^ (b >>> 22), 2869860233); c = Math.imul(a ^ (c >>> 17), 951274213); d = Math.imul(b ^ (d >>> 19), 2716044179);
  const h = [a ^ b ^ c ^ d, b ^ a, c ^ a, d ^ a].map((x) => (x >>> 0).toString(16).padStart(8, "0")).join(""), id = [h.slice(0, 8), h.slice(8, 12), `4${h.slice(13, 16)}`, `8${h.slice(17, 20)}`, h.slice(20)];
  return `${starts}${id.join(like === "hex" ? "" : "-")}`.slice(0, most);
}
/** What is given, with the key in its place. One that is there already stays. */
function keyed(how, given, key) {
  const [head] = how.repeat.at, put = (v, [k, ...rest]) => (!rest.length ? (v[k] === undefined ? { ...v, [k]: key } : v) : v[k] !== undefined && (typeof v[k] !== "object" || v[k] === null || Array.isArray(v[k])) ? v : { ...v, [k]: put(v[k] ?? {}, rest) });
  const { body } = given, inside = typeof body === "object" && body !== null && !Array.isArray(body) && how.body && !how.body.includes("body") && how.body.includes(head);
  return inside ? { ...given, body: put(body, how.repeat.at) } : put(given, how.repeat.at);
}

/** The request for what a call is given: { path: { its blanks, ready for an address }, query: "?a=b", headers, body }. `how` says which name goes where. */
function request(how, given, words) {
  const query = [], headers = {}, body = {}, path = {}, { repeat } = how, key = repeat && keyFor(words, repeat.like);
  if (repeat?.at) given = keyed(how, given, key);
  let whole;
  const plain = (v) => (typeof v === "object" ? JSON.stringify(v) : String(v)), add = (k, v) => query.push(`${encodeURIComponent(k)}=${encodeURIComponent(plain(v))}`);
  for (const [name, open] of Object.entries(how.path ?? {})) {
    const v = given[name], one = Array.isArray(v) ? v.map(plain).join(",") : v === undefined || v === null ? "" : plain(v);
    if (!one) throw new Failed(`"${how.title}" was not sent: "${name}" is needed for its address.`);
    // A value may not climb out of its place in the address.
    if (/^\.{1,2}$/.test(one) || (open && one.split("/").some((p) => p === ".." || p === "."))) throw new Failed(`"${how.title}" was not sent: "${name}" cannot be ${JSON.stringify(one)}.`);
    path[name] = open ? one.split("/").map(encodeURIComponent).join("/") : encodeURIComponent(one);
  }
  for (const [name, by] of Object.entries(how.query ?? {})) {
    const v = given[name] ?? how.always?.[name];
    if (v === undefined || v === null) continue;
    if (Array.isArray(v) && by && by !== "[]") add(name, v.map(plain).join(by)); else for (const x of [v].flat()) add(by === "[]" && Array.isArray(v) && !name.endsWith("[]") ? `${name}[]` : name, x);
  }
  for (const name of how.headers ?? []) if (given[name] !== undefined) headers[name] = plain(given[name]);
  if (repeat?.header) headers[repeat.header] = key;
  if (how.body) {
    for (const [name, v] of Object.entries(given)) if (name === "body" && !how.body.includes("body")) whole = v; else if (how.body.includes(name) || (how.open && !how.names.includes(name))) body[name] = v;
  }
  if (how.target) headers["X-Amz-Target"] = how.target;
  const sent = whole === undefined ? body : typeof whole === "object" && !Array.isArray(whole) ? { ...whole, ...body } : whole;
  return { path, query: query.length ? `${how.asked ? "&" : "?"}${query.join("&")}` : "", headers, ...(how.body ? { body: how.graph ? { query: graph(how.graph, sent, repeat?.directive ? ` @${repeat.directive}(key: ${JSON.stringify(key)})` : "") } : how.form ? form(sent, how.form.first) : how.text ? JSON.stringify(sent) : sent } : {}) };
}

/** A body as a form writes it: "items[0][price]=20". */
function form(body, first = {}) {
  const out = [], add = (name, v) => {
    if (v === undefined) return;
    if (Array.isArray(v)) return v.forEach((x, i) => add(`${name}[${i}]`, x));
    if (typeof v === "object" && v !== null) return Object.entries(v).forEach(([k, x]) => add(`${name}[${k}]`, x));
    out.push(`${encodeURIComponent(name)}=${encodeURIComponent(v === null ? "" : String(v)).replace(/%20/g, "+")}`);
  };
  for (const [k, v] of Object.entries({ ...first, ...body })) add(k, v);
  return out.join("&");
}
/** A GraphQL request. `kinds` says which fields are bare words and which are numbers. */
function graph({ does, call, asks, size, kinds }, body, mark) {
  const bare = (v, kind) => {
    if (Array.isArray(v)) return `[${v.map((x) => bare(x, kind)).join(", ")}]`;
    if (typeof v === "object" && v !== null) return `{${Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `${k}: ${bare(x, kind?.[k])}`).join(", ")}}`;
    if (typeof v === "string" && ((Array.isArray(kind) && kind.includes(v) && /^[_A-Za-z]\w*$/.test(v)) || (kind === "number" && v.trim() !== "" && !Number.isNaN(Number(v))))) return v;
    return JSON.stringify(v ?? null);
  };
  const sent = { ...body };
  if (size && sent[size] === undefined && sent.last === undefined) sent[size] = 50;
  const given = Object.entries(sent).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${bare(v, kinds?.[k])}`).join(", ");
  return `${does} { ${call}${given ? `(${given})` : ""}${mark}${asks} }`;
}

/** What a platform answered: { got } or { why }. `reply`: { statusCode, body } as it came, or { error } where nothing did. */
function answer(how, reply, person) {
  const code = reply.statusCode ?? statusIn(reply), read = how.effect === "read", { platform, title } = how;
  let body = reply.statusCode === undefined ? textIn(reply) : reply.body;
  if (typeof body === "string" && /^\s*[[{]/.test(body)) { try { body = JSON.parse(body); } catch { /* Kept as text. */ } }
  const said = whyIn(body, how.reason) ?? (code ? `answered ${code}` : "no answer");
  if (!read && (!code || code >= 500)) return { why: `${platform} ${code ? `answered with a fault of its own (${code})` : "could not be reached"}, so it is not known whether "${title}" was done. Do not do it again: look first whether it is there, or tell the person to.` };
  if (!code || code >= 500) return { why: `${platform} ${code ? `is not working at the moment (${code}: ${said})` : "could not be reached"}. Say that it cannot be reached now; do not guess what it would have said.` };
  if (code === 401) return { sign: true, why: how.whose === "person" ? `${person?.name ?? "The person"} has not signed in to ${platform}, or the sign-in has ended. ${said}` : `${platform} does not take this agent's sign-in. Whoever looks after it has to connect it again.` };
  if (code === 403) return { why: how.whose === "person"
    ? `${person?.name ?? "The person"} does not have the right to do this in ${platform}: ${title.toLowerCase()}. ${platform} said: ${said}. Tell them that in plain words, and that somebody who looks after ${platform} can give it to them. Do not look for another way to do or to read the same.`
    : `The account this agent uses in ${platform} does not have the right to do this: ${title.toLowerCase()}. ${platform} said: ${said}. Say so, and do not look for another way.` };
  if (code === 429) return { why: `${platform} is taking no more calls for now, so this was not done. Say so, and that it can be tried later.` };
  if (code >= 400) return { why: `${platform} refused: ${said}` };
  if (how.graph && body && typeof body === "object") {
    const own = body.data?.[how.graph.call], wrong = [body.errors, own?.userErrors, own?.errors].find((x) => Array.isArray(x) && x.length);
    if (wrong) return { why: `${platform} refused: ${wrong.map((e) => e?.message ?? String(e)).join("; ")}` };
    body = own ?? null;
  }
  // Some answer 200 and say no inside: { ok: false, error: "channel_not_found" }.
  if (body && typeof body === "object" && (body.ok === false || body.success === false) && (body.error ?? body.errors ?? body.message) !== undefined) return { why: `${platform} refused: ${said}` };
  const got = body === "" ? undefined : body;
  return { got: how.see ? seen(got, how.see) : got };
}
function statusIn(reply) { const e = reply.error ?? reply; return Number(/^\d{3}(?= - )/.exec(String(e?.message ?? e))?.[0] ?? e?.httpCode ?? e?.status) || 0; }
function textIn(reply) { const e = reply.error ?? reply, t = String(e?.message ?? e?.description ?? e).replace(/^\d{3} - /, ""); try { const x = JSON.parse(t); return typeof x === "string" ? JSON.parse(x) : x; } catch { return t; } }
function whyIn(v, reason) {
  if (typeof v === "string") return v.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 600) || undefined;
  // Where the platform puts it, as its description says.
  const there = reason?.replace(/\[(\d*|\*)\]/g, ".$1").split(".").filter(Boolean).reduce((x, k) => (Array.isArray(x) ? (/^\d+$/.test(k) ? x[Number(k)] : k === "*" ? x[0] : x[0]?.[k]) : x?.[k]), v);
  if (there !== undefined && there !== null && there !== "") return (typeof there === "string" ? there : JSON.stringify(there)).slice(0, 600);
  const all = [];
  const look = (x, left) => { if (Array.isArray(x)) return x.forEach((y) => look(y, left)); if (typeof x !== "object" || x === null || left < 0) return; for (const [k, y] of Object.entries(x)) if (typeof y === "string" && y && /^(message|detail|details|error_?description|title|reason|description|error|error_?message|errorsummary)$/i.test(k)) all.push(y); else look(y, left - 1); };
  look(v, 4);
  return all.length ? [...new Set(all)].join("; ").slice(0, 600) : undefined;
}

/** An answer without the fields that may not be seen. */
function seen(got, see) {
  const low = (s) => s.toLowerCase(), hits = (names, path) => names.some((x) => (x.includes(".") ? low(x) === low(path.join(".")) : low(x) === low(path.at(-1) ?? "")));
  const walkIn = (v, path, kept) => {
    if (Array.isArray(v)) { const all = v.map((x) => walkIn(x, path, kept)).filter((x) => x !== undefined); return kept || !path.length || all.length ? all : undefined; }
    if (typeof v !== "object" || v === null) return kept ? v : undefined;
    const out = {};
    for (const [k, x] of Object.entries(v)) { const at = [...path, k]; if (see.never && hits(see.never, at)) continue; const y = walkIn(x, at, kept || hits(see.only ?? [], at)); if (y !== undefined) out[k] = y; }
    return kept || !path.length || Object.keys(out).length ? out : undefined;
  };
  return walkIn(got, [], !see.only) ?? null;
}

function at(v, path) { return path.reduce((x, k) => (typeof x === "object" && x !== null ? x[k] : undefined), v); }

/** What to ask for the page after this one: { given } or { query }. Nothing: this was the last. */
function nextPage(how, given, got, headers, count) {
  const p = how.pages, link = /<([^>]+)>\s*;\s*rel="?next"?/i.exec(headers?.link ?? "")?.[1];
  const byUrl = (url) => ({ query: `?${url.split("?")[1] ?? ""}` });
  if (link) return byUrl(link);
  if (!p) return undefined;
  const rows = at(got, how.list ?? []), said = p.next && (got?.[p.next.join(".")] ?? at(got, p.next)), size = Number(given[p.size]);
  if (!Array.isArray(rows) || !rows.length || moreIn(got) === false) return undefined;
  if (typeof said === "string" && /^https?:\/\//.test(said)) return byUrl(said);
  if (said !== undefined && said !== null && said !== "" && said !== false) return { given: { ...given, [p.ask]: said } };
  if ((p.next && p.how !== "page" && p.how !== "offset") || (size > 0 && rows.length < size)) return undefined;
  if (p.how === "offset") return { given: { ...given, [p.ask]: count } };
  if (p.how === "page") return { given: { ...given, [p.ask]: Number(given[p.ask] ?? 1) + 1 } };
  if (p.how === "cursor" && /after/i.test(p.ask) && moreIn(got) === true) return { given: { ...given, [p.ask]: rows.at(-1).id } };
  return undefined;
}
function moreIn(v, deep = 2) { if (typeof v !== "object" || v === null || Array.isArray(v)) return undefined; for (const k of ["has_more", "hasMore", "hasNextPage", "more"]) if (typeof v[k] === "boolean") return v[k]; if (deep) for (const x of Object.values(v)) { const m = moreIn(x, deep - 1); if (m !== undefined) return m; } return undefined; }

/** The records of all pages in the place of the first page's, each once. */
function paged(pages, path) {
  const put = (v, [head, ...rest], rows) => (head === undefined ? rows : { ...v, [head]: put(v?.[head], rest, rows) }), had = new Set();
  if (!path || !Array.isArray(at(pages[0], path))) return pages[0];
  const rows = pages.flatMap((p) => at(p, path) ?? []).filter((r) => { const k = JSON.stringify(r); return typeof r !== "object" || (had.has(k) ? false : had.add(k)); });
  return put(pages[0], path, rows);
}

/**
 * One turn of a tool: takes in what came back, goes through the steps again, and says what to do now.
 * Gives { do, state } with, for "call": step and calls, each with its request; "check": writes to be judged and asked about;
 * "wait": seconds; "done": out, which is what the model is told. `back` holds one reply for each call, or the word of the check.
 */
async function turn(tool, calls, was, back) {
  const s = { ...was, answers: { ...was.answers }, sent: { ...was.sent }, notes: [...(was.notes ?? [])] }, had = s.doing, { person } = s.scope;
  delete s.doing;
  const go = (what, more) => ({ do: what, ...more, state: { ...s, doing: { do: what, ...more } } });
  const done = (out) => ({ do: "done", out, state: s });
  const no = (why) => { const n = Object.entries(s.answers).filter(([k, v]) => !("why" in v) && calls[k.replace(/\[\d+\]/g, "")]?.effect !== "read").length; return done({ "not done": `${why}${n ? ` Before that, ${n === 1 ? "one write" : `${n} writes`} of this tool had been done and still stand${n === 1 ? "s" : ""}.` : ""}` }); };
  const send = (step, list) => {
    try { const out = go("call", { step, calls: list }); return { ...out, requests: list.map((c) => { const r = request(calls[step], c.given, `${s.key}/${c.at}`); return c.query ? { ...r, query: c.query } : r; }) }; } catch (e) { if (e instanceof Failed) return no(e.message); throw e; }
  };

  if (s.wrong) return no(`Not run: ${s.wrong}.`);
  // What is asked about: the call, its values, and what this tool says about asking where it says anything.
  const about = (steps) => (w) => ({ ...w, call: calls[w.step].call, ...calls[w.step].ask, ...(tool.asks && !w.open && calls[w.step].ask ? { over: tool.asks(s.scope, steps) } : {}) });
  if (had?.do === "wait") return send(had.step, had.calls);
  if (had?.do === "check") {
    const said = back[0] ?? {};
    if (said.go !== "yes") return no(said.tell ?? "It was not allowed.");
    for (const w of said.writes) { s.sent[w.at] = { of: w.of, given: w.given, ...(w.hide?.length ? { hide: w.hide } : {}) }; s.notes.push(...(w.say ?? [])); }
    s.yes = said.yes;
  }
  if (had?.do === "show") { const c = had.of; s.answers[c.at] = { got: back[0]?.got }; if (back[0]?.left) s.notes.push(`${back[0].left} more were left out, because a rule keeps them from this person.`); }
  if (had?.do === "call") {
    const how = calls[had.step], left = [];
    let seconds = 0;
    for (const [i, c] of had.calls.entries()) {
      const reply = back[i] ?? { error: "no answer" }, code = reply.statusCode ?? statusIn(reply), tries = c.tries ?? 1;
      // One that was turned away for coming too fast was not done, so it may be sent again; so may a read, whatever went wrong.
      if ((code === 429 || ((how.effect === "read" || how.repeat) && (!code || code >= 500))) && tries < (code ? 4 : 2)) { left.push({ ...c, tries: tries + 1, ...(code !== 429 && how.effect !== "read" ? { lost: true } : {}) }); seconds = Math.max(seconds, Math.min(60, Number(reply.headers?.["retry-after"]) || 2 ** (tries - 1))); continue; }
      const r = c.lost && code === 409 ? { unsure: true, why: `${how.platform} was sent this twice, since no answer came, and refused the second as a repeat. It was most likely done the first time: look whether it is there, and do not do it again.` } : answer(how, reply, person);
      if ("why" in r) { s.answers[c.at] = r; continue; }
      const pages = [...(c.pages ?? []), r.got], next = nextPage(how, c.given, r.got, reply.headers, pages.reduce((n, p) => n + (at(p, how.list ?? [])?.length ?? 0), 0));
      if (next && pages.length < (how.most ?? 1)) { left.push({ at: c.at, given: c.given, ...next, pages }); continue; }
      if (next && how.list) s.notes.push("There are more than these: only the first pages were read. Do not take what is missing here as not there.");
      let got = paged(pages, how.list);
      if (s.sent[c.at]?.hide) got = seen(got, { never: s.sent[c.at].hide });
      if (how.shown) return go("show", { of: { at: c.at, step: had.step, given: c.given }, got });
      s.answers[c.at] = { got };
      if (how.kept) s.done = [...(s.done ?? []), { call: how.kept, given: c.given, got, at: new Date().toISOString() }];
    }
    if (left.length) return seconds ? go("wait", { seconds, step: had.step, calls: left }) : send(had.step, left);
  }

  const now = await walk(tool.steps, s.scope, s.answers, calls), notes = [...new Set([...now.notes, ...s.notes])], more = notes.length ? { notes } : {};
  // A rule may look at what an earlier step gave, so that goes with what is about to be done. A step still to come is not in it.
  const known = (v) => (Array.isArray(v) ? v.map(known) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).flatMap((k) => { try { return [[k, known(v[k])]]; } catch (e) { if (e instanceof NotYet) return []; throw e; } })) : v);
  const judged = (writes) => ({ ...go("check", { writes: writes.map(about(now.steps)), ...(s.done ? { before: s.done } : {}) }), steps: known(now.steps) });
  if (now.failed) return no(now.failed);
  if (now.stop !== undefined) return done({ result: now.stop, ...more });
  if (now.due.length) {
    const due = now.due.filter((d) => d.step === now.due[0].step), all = calls[due[0].step].shown ? due.slice(0, 1) : due;
    if (calls[due[0].step].judged && !all.every((d) => s.sent[d.at])) return judged(all);
    return send(due[0].step, all.map((d) => ({ at: d.at, given: s.sent[d.at]?.given ?? d.given })));
  }
  if (now.writes.length) {
    const [w] = now.writes, sent = s.sent[w.at];
    if (w.open || w.later) return no("What would be written hangs on something that did not come back.");
    if (sent?.of !== JSON.stringify(w.given)) return judged(now.writes);
    return send(w.step, [{ at: w.at, given: sent.given }]);
  }
  let result;
  try { result = tool.give ? tidy(tool.give({ ...s.scope, steps: now.steps, failed: now.lost })) : now.steps[tool.last.findLast((k) => now.steps[k] !== undefined)]; } catch (e) { return no(`It was done, but what came of it could not be put together: ${e.message}.`); }
  return done({ result: result ?? "Done.", ...more });
}

/** What the model gave, as the tool wants it, or what is wrong with it. Text that is plainly a number is one. */
function fitting(takes, input) {
  const out = {}, wrong = [];
  for (const k of Object.keys(input)) if (!Object.hasOwn(takes, k)) wrong.push(`there is no "${k}"; it takes ${Object.keys(takes).join(", ") || "nothing"}`);
  for (const [k, f] of Object.entries(takes)) {
    let v = input[k];
    if (v === undefined || v === null || v === "") { if (f.required) wrong.push(`"${k}" is needed: ${f.about}`); continue; }
    const no = (what) => wrong.push(`"${k}" must be ${what}, not ${JSON.stringify(v)?.slice(0, 80)}`);
    if (f.type === "number" || f.type === "whole") {
      if (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim())) v = Number(v);
      if (typeof v !== "number" || !Number.isFinite(v)) { no("a number"); continue; }
      if (f.type === "whole" && !Number.isInteger(v)) { no("a whole number"); continue; }
    } else if (f.type === "yes/no") { if (v === "true" || v === "false") v = v === "true"; if (typeof v !== "boolean") { no("true or false"); continue; } } else if (f.type === "list") {
      if (typeof v === "string") { try { v = JSON.parse(v); } catch { v = v.split(",").map((x) => x.trim()); } }
      if (!Array.isArray(v)) { no("a list"); continue; }
      if (f.choices && v.some((x) => !f.choices.includes(String(x)))) { no(`from ${f.choices.join(", ")}`); continue; }
    } else {
      if (typeof v === "number" || typeof v === "boolean") v = String(v);
      if (typeof v !== "string") { no("text"); continue; }
      if (f.type === "date" && (!/^\d{4}-\d\d-\d\d/.test(v) || Number.isNaN(Date.parse(v)))) { no("a date such as 2026-06-15"); continue; }
      if (f.choices && !f.choices.includes(v)) { no(`one of ${f.choices.join(", ")}`); continue; }
    }
    out[k] = v;
  }
  return { input: out, wrong };
}
/** How a tool stands before its first call. `about`: { person, today, now, setting, event, memory }. */
function begin(tool, about, input, key) {
  const got = fitting(tool.takes, input), { person, today, now, setting, event, memory } = about;
  return { key, scope: { input: got.input, person, today, now, setting, event, memory }, answers: {}, sent: {}, notes: [], ...(got.wrong.length ? { wrong: got.wrong.join("; ") } : {}) };
}

/** An answer cut to a size a model can read, with what was left out said in its place. */
function cutTo(value, most = 24000) {
  const size = (v) => (JSON.stringify(v) ?? "").length;
  if (size(value) <= most) return value;
  for (const [rows, chars] of [[50, 2000], [20, 800], [10, 300], [5, 160], [3, 80]]) {
    const cut = (v, deep) => (typeof v === "string" ? (v.length > chars ? `${v.slice(0, chars)}… (${v.length} characters)` : v) : Array.isArray(v) ? (v.length > rows ? [...v.slice(0, rows).map((x) => cut(x, deep + 1)), `… and ${v.length - rows} more, left out to save room`] : v.map((x) => cut(x, deep + 1))) : typeof v === "object" && v !== null ? Object.fromEntries(Object.entries(v).slice(0, deep ? rows * 3 : 200).map(([k, x]) => [k, cut(x, deep + 1)])) : v);
    const s = cut(value, 0);
    if (size(s) <= most) return s;
  }
  return `${JSON.stringify(value).slice(0, most)}… (cut: ${size(value)} characters in all)`;
}

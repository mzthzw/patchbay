// The pages a person sees: signing in, and answering a question. Plain, and without a script.
export const safe = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const STYLE = `:root{color-scheme:light dark}*{box-sizing:border-box}body{font:17px/1.5 system-ui,sans-serif;max-width:40rem;margin:8vh auto;padding:0 1.25rem}h1{font-size:1.5rem;line-height:1.25}h2{font-size:1.05rem;margin:1.5rem 0 .25rem}dl{margin:0;border-top:1px solid #8886}dl div{display:grid;grid-template-columns:minmax(8rem,1fr) 2fr;gap:1rem;padding:.45rem 0;border-bottom:1px solid #8886}dt{opacity:.75}dd{margin:0;overflow-wrap:anywhere;white-space:pre-wrap}label{display:block;margin:1rem 0 .25rem}input,select,textarea{font:inherit;width:100%;padding:.5rem;border:1px solid #777;border-radius:.4rem;background:Canvas;color:CanvasText}.go{display:flex;gap:.75rem;margin-top:1.5rem}button{font:inherit;padding:.6rem 1.2rem;border:1px solid;border-radius:.4rem;background:Canvas;color:CanvasText;cursor:pointer}button.yes{background:CanvasText;color:Canvas}:focus-visible{outline:3px solid Highlight;outline-offset:3px}.wrong{border-left:4px solid #c33;padding-left:.75rem}@media(max-width:30rem){dl div{grid-template-columns:1fr;gap:0}}`;
export function page(res, code, title, body, headers = {}) {
  res.writeHead(code, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-frame-options": "DENY", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'", ...headers });
  res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${safe(title)}</title><style>${STYLE}</style><main><h1>${safe(title)}</h1>${body}</main></html>`);
}
export const over = (res) => page(res, 400, "This link has run out", "<p>Ask the agent again, and it gives you a new one.</p>");
export const closed = (res, says) => page(res, 410, "This question is closed", `<p>${safe(says ?? "It was answered, or the work it belongs to has ended.")}</p>`);

const label = (k) => { const s = String(k).replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase(); return s[0].toUpperCase() + s.slice(1); };
const shown = (v) => (typeof v === "string" ? v : typeof v === "object" && v !== null ? JSON.stringify(v, null, 1) : String(v));
const facts = (o) => `<dl>${Object.entries(o ?? {}).filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => `<div><dt>${safe(label(k))}</dt><dd>${safe(shown(v))}</dd></div>`).join("")}</dl>`;
function field(name, f, was) {
  const id = `f-${name}`, more = f.required ? " required" : "", v = was?.[name] ?? f.value ?? "";
  if (f.type === "choice") return `<label for="${safe(id)}">${safe(f.about ?? label(name))}</label><select id="${safe(id)}" name="${safe(name)}"${more}><option value=""></option>${(f.choices ?? []).map((c) => `<option${String(v) === String(c) ? " selected" : ""}>${safe(c)}</option>`).join("")}</select>`;
  if (f.type === "yes or no") return `<label for="${safe(id)}">${safe(f.about ?? label(name))}</label><select id="${safe(id)}" name="${safe(name)}"${more}><option value=""></option><option value="true">Yes</option><option value="false">No</option></select>`;
  return `<label for="${safe(id)}">${safe(f.about ?? label(name))}</label><input id="${safe(id)}" name="${safe(name)}" type="${f.type === "date" ? "date" : "text"}"${/number|whole|money/.test(f.type) ? " inputmode=\"decimal\"" : ""} value="${safe(v)}"${more}>`;
}
/** A question with everything one yes covers. */
export function question(res, w, person, mark, wrong, was) {
  const writes = w.writes ?? [];
  page(res, wrong ? 422 : 200, w.says || w.title, `${wrong ? `<p class="wrong" role="alert">${safe(wrong)}</p>` : ""}<p>${safe(w.title)} asks for ${safe(w.asker)}. You answer as <b>${safe(person.name)}</b>${person.email && person.email !== person.name ? ` (${safe(person.email)})` : ""}.</p>
${w.because?.length ? `<p>${w.because.map((b) => safe(b.says)).join("<br>")}</p>` : ""}${writes.map((x) => `<h2>${safe(x.title)}</h2>${facts(x.send)}${x.from ? Object.entries(x.from).map(([k, v]) => `<p>${safe(label(k))} comes from ${safe(v)}.</p>`).join("") : ""}`).join("")}
<form method="post"><input type="hidden" name="_as" value="${safe(mark)}">${Object.entries(w.form ?? {}).map(([k, f]) => field(k, f, was)).join("")}<label for="f-says">Anything to add</label><textarea id="f-says" name="_says" rows="2">${safe(was?._says)}</textarea><div class="go"><button class="yes" name="_yes" value="yes">Yes</button><button name="_yes" value="no" formnovalidate>No</button></div></form>`);
}
/** Signing in to a platform: on to its own page, or a key typed here. */
export function signIn(res, title, x, person) {
  const who = person.alone ? `${safe(title)} then uses this account for work that begins by itself.` : `${safe(title)} then works in ${safe(x.title)} as <b>${safe(person.name ?? person.id)}</b>${person.email ? ` (${safe(person.email)})` : ""}, and can do there what that person can. If that is not you, close this page.`;
  const kind = x.auth.kind, names = kind === "basic" ? { user: x.auth.user || "User", secret: x.auth.secret || "Password" } : kind === "key" ? { token: `Your ${x.title} key` } : undefined;
  page(res, 200, `Sign in to ${x.title}`, `<p>${who}</p><form method="post">${names ? Object.entries(names).map(([k, l]) => `<label for="f-${k}">${safe(l)}</label><input id="f-${k}" name="${k}" type="${k === "user" ? "text" : "password"}" autocomplete="off" required>`).join("") : ""}<div class="go"><button class="yes">${names ? "Keep it for me" : `Go on to ${safe(x.title)}`}</button></div></form>`);
}
export const lets = (res, title, name, person, mark) => page(res, 200, `Let ${name} use ${title}?`, `<p>${safe(name)} then works with ${safe(title)} as <b>${safe(person.name)}</b>${person.email ? ` (${safe(person.email)})` : ""}, and can do through it what you can. Questions still come to you.</p><p>If you did not begin this yourself, close this page.</p><form method="post"><input type="hidden" name="_as" value="${safe(mark)}"><div class="go"><button class="yes">Let it</button></div></form>`);

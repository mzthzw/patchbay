// What an amount in a call comes to. Some platforms count in pence, some in pounds, and the yen has no smaller part, so 5000
// may be 50 pounds, 5,000 pounds or 5,000 yen. `counts` says which, for one call: { other: how the platform counts, "smallest"
// or "whole"; as: fields that are counted otherwise, or "unsure" where nobody says; places: what its smallest coins are, where
// that is not the usual }. Where it is not known nothing here guesses. Kept in step with src/runtime/money.ts by tests.

function bareName(k) { return k.toLowerCase().replace(/[^a-z]/g, ""); }

function isAmountName(name, up, beside) {
  const n = bareName(name);
  return /^(amount|amountto\w+|amountin\w+|total|totalamount|amountdue|paymentamount|value|sum|grandtotal|unitamount|price|unitprice|(?:total|payment)?amount(?:usd|eur|gbp)?cents)$/.test(n) && (n !== "value" || /amount|money|price|total|payment|balance|sum/.test(bareName(up)) || beside.some(isCurrencyName));
}

function isCurrencyName(k) { return /^(currency|currencycode|currencyisocode|currencyid|ccy)$/.test(bareName(k)); }

function isRecord(v) { return typeof v === "object" && v !== null && !Array.isArray(v); }

function plainAmount(v) { return typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : undefined; }

function currencyBeside(o) { for (const [k, v] of Object.entries(o)) if (isCurrencyName(k) && typeof v === "string" && /^[A-Za-z]{3}$/.test(v)) return v.toUpperCase(); return undefined; }

/** How many places after the point a currency has. */
function coinPlaces(currency) { return /^(BIF|CLP|DJF|GNF|ISK|JPY|KMF|KRW|PYG|RWF|UGX|VND|VUV|XAF|XOF|XPF)$/.test(currency) ? 0 : /^(BHD|IQD|JOD|KWD|LYD|OMR|TND)$/.test(currency) ? 3 : 2; }

/** One number of a call as money: { amount, currency, small: it was sent in the smallest coin, unsure: the field nobody says the unit of }. */
function coinIn(counts, path, n, currency, usual) {
  const names = path.filter((k) => !/^\d+$/.test(k)), name = names.at(-1), unit = counts.as?.[names.join(".")] ?? (/(cents|pence|minorunits?|inminor|minor|subunits?)$/.test(bareName(name)) ? "smallest" : counts.other), own = currency ? { currency } : {}, known = unit === "smallest" || unit === "whole";
  // Nothing that is counted in the smallest coin has a part after the point, and nought is nought.
  if (unit === "whole" || n === 0 || (!known && !Number.isInteger(n))) return { amount: n, ...own };
  if (!known) return { amount: n, ...own, unsure: name };
  const c = currency ?? usual?.toUpperCase() ?? "", places = counts.places?.[c] ?? coinPlaces(c);
  return { amount: Number((n / 10 ** places).toFixed(places + 6)), ...own, small: true };
}

/** The number at a path of what is sent or given back, with the currency that stands beside it or above it. */
function coinAt(counts, path, all, n, usual) {
  let v = all, currency;
  for (const k of path) { while (Array.isArray(v)) v = v[0]; if (isRecord(v)) currency = currencyBeside(v) ?? currency; if (!/^\d+$/.test(k)) v = isRecord(v) ? v[k] : undefined; }
  return coinIn(counts, path, n, currency, usual);
}

/** How much money a call moves, as far as what is sent says. Payments in several currencies cannot be added up. */
function amountIn(counts, sent, usual) {
  let best, any;
  const look = (v, path, currency) => {
    if (Array.isArray(v)) return v.forEach((x) => look(x, path, currency));
    if (!isRecord(v)) return;
    const own = currencyBeside(v) ?? currency, keys = Object.keys(v);
    any ??= own;
    for (const [k, x] of Object.entries(v)) {
      const n = plainAmount(x), name = bareName(k), here = [...path, k];
      if (n !== undefined && isAmountName(k, path.at(-1) ?? "", keys)) {
        const rank = path.length * 10 + (name.includes("amount") ? 0 : 1), many = /^(unitamount|price|unitprice)/.test(name) ? plainAmount(Object.entries(v).find(([q]) => /^(quantity|qty)$/.test(bareName(q)))?.[1]) ?? 1 : 1, a = coinIn(counts, here, Math.abs(n), own, usual), one = { ...a, amount: a.amount * many };
        // Several at the same depth are several payments.
        if (!best || rank < best.rank) best = { rank, all: [one] }; else if (rank === best.rank) best.all.push(one);
      }
      if (typeof x === "object") look(x, here, own);
    }
  };
  look(sent, []);
  if (!best) return undefined;
  const { all } = best, unsure = all.find((a) => a.unsure)?.unsure, currency = all.find((a) => a.currency)?.currency ?? any;
  if (new Set(all.map((a) => a.currency).filter(Boolean)).size > 1) return undefined;
  if (currency && !all[0].currency && !unsure && usual !== currency) return { ...amountIn(counts, sent, currency), currency };
  return { amount: Number(all.reduce((t, a) => t + a.amount, 0).toFixed(6)), ...(currency ? { currency } : {}), ...(unsure ? { unsure } : {}), ...(all.some((a) => a.small) ? { small: true } : {}) };
}

/** The currency of a record that was read before, where what is sent points at it and does not say: the payment a refund is of. */
function currencySeen(before, sent) {
  const ids = new Set(), gather = (v) => { if (typeof v === "string") { if (v.length > 3 && /[\d_]/.test(v)) ids.add(v); } else if (typeof v === "object" && v !== null) Object.values(v).forEach(gather); };
  gather(sent);
  let left = 20000;
  const look = (v) => {
    if (typeof v !== "object" || v === null || left-- < 0) return undefined;
    if (isRecord(v)) { const c = currencyBeside(v); if (c && Object.values(v).some((x) => typeof x === "string" && ids.has(x))) return c; }
    for (const x of Object.values(v)) { const c = look(x); if (c) return c; }
    return undefined;
  };
  if (ids.size) for (const b of before.toReversed()) { const c = look(b.got); if (c) return c; }
  return undefined;
}

/** How much a call moves, with the currency of the record it is about where the call names none. */
function movedBy(counts, given, usual, before) {
  const seen = currencySeen(before, given), a = amountIn(counts, given, seen ?? usual);
  return a && !a.currency && seen ? { ...a, currency: seen } : a;
}

/**
 * Whether a tool that asks over an amount asks for this write. `w.over`: { most, currency, n: the amount, at: where it goes, by step }.
 * What it compares goes straight into a call, this one or another: it is counted as that call counts it.
 */
function askOver(calls, w, before) {
  const { most, currency, at } = w.over, own = at[w.step], to = own ?? Object.values(at)[0], call = calls[w.call], number = (v) => (v === "" || v === null || v === undefined ? NaN : Number(v));
  const n = number(w.over.n), bare = Number.isFinite(n) && Math.abs(n) <= most ? "yes" : "ask", sent = own ? number(own.path.reduce((v, k) => v?.[k], w.given)) : n;
  const a = movedBy(call.coins ?? {}, w.given, currency, before), one = to && Number.isFinite(sent) ? coinAt(calls[to.call].coins ?? {}, to.path, own ? w.given : {}, sent, a?.currency ?? currency) : call.effect === "money" ? a : undefined;
  if (!one) return bare;
  const other = one.currency ?? a?.currency;
  return one.unsure || Math.abs(one.amount) > most || (currency && other && other !== currency) ? "ask" : to ? "yes" : bare;
}

// ---- for rules

function unsureOf(platform, field) { return `it is not known whether ${platform} counts "${field}" in pounds or in pence: its description does not say`; }

function amountText(a) { return a.unsure ? `${a.amount}, in pounds or in pence is not known` : a.currency ? moneyText(money(a.amount, a.currency)) : grouped(a.amount, 2); }

/** For the rules: an amount of this call, or of the answer to a read, as money in whole pounds. `by`: the rule divides it by 100 itself. */
function coinOf(call, given, before) {
  return (v, { as, by = 1 }, usual, name, from) => {
    const had = isMoney(v), n = had ? v.amount : toNumber(v), counts = from ? from.coins : call.coins;
    if (typeof n !== "number" || !counts) return v;
    const all = Number((n * by).toPrecision(15)), own = had ? v.currency.toUpperCase() : usual, seen = from ? undefined : currencySeen(before, given);
    const a = coinAt(counts, had ? [...as, "amount"] : as, from ? from.answer : given, all, seen ?? own), currency = a.currency ?? seen;
    // Divided by hand though the platform does not count in pence: that is what the rule says, and it stays.
    if (by !== 1 && (a.unsure || a.amount === n * by)) return a.amount === n * by && currency && !a.unsure && own !== currency ? money(n, currency) : v;
    if (a.unsure) return new Unclear("kind", `${name} is ${say(v)}, and ${unsureOf(from ? from.platform : call.platform, a.unsure)}`, name);
    return currency ?? own ? money(a.amount, currency ?? own) : a.amount;
  };
}

/** What is to be written, with every amount that is sent in pence the way people write it. */
function asWritten(call, given, before) {
  if (!call.coins) return given;
  const usual = movedBy(call.coins, given, undefined, before)?.currency;
  const show = (v, path) => {
    if (Array.isArray(v)) return v.map((x) => show(x, path));
    if (!isRecord(v)) return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => {
      const n = plainAmount(x), a = n !== undefined && isAmountName(k, path.at(-1) ?? "", Object.keys(v)) ? coinAt(call.coins, [...path, k], given, n, usual) : undefined, currency = a?.currency ?? usual;
      return [k, a?.small && a.amount ? amountText({ ...a, ...(currency ? { currency } : {}) }) : show(x, [...path, k])];
    }));
  };
  return show(given, []);
}

/**
 * Money that is about to be moved, against what may be moved by itself (`over`) and in one day (`spend`). What cannot be told is not let through.
 * Gives { tell } where it may not go, or { count } with what to add up.
 */
function moving({ over, spend }, call, given, before, today) {
  const no = (why) => ({ tell: `"${call.title}" was not done: ${why}` }), moved = (usual) => movedBy(call.coins ?? {}, given, usual, before);
  if (over) {
    const a = moved(over.currency);
    if (!a || a.unsure || a.amount > over.amount || (over.currency && a.currency && a.currency !== over.currency)) return no(`${a?.unsure ? unsureOf(call.platform, a.unsure) : a ? `it moves ${amountText(a)}` : "how much it moves cannot be told"}, and more than ${over.amount}${over.currency ? ` ${over.currency}` : ""} is for a person to do.`);
  }
  if (!spend) return {};
  const a = moved(spend.currency), most = `${spend.perDay} ${spend.currency} a day`;
  if (!a) return no(`how much it moves cannot be told from what is sent, and this agent has a limit of ${most}.`);
  if (a.unsure) return no(`this agent has a limit of ${most}, and ${unsureOf(call.platform, a.unsure)}.`);
  if (a.currency && a.currency !== spend.currency) return no(`it is in ${a.currency} and the limit is ${most}.`);
  return { count: { key: `moved/${today}`, n: a.amount, most: spend.perDay, passed: (was) => no(`${a.amount} on top of the ${was} moved today would pass the limit of ${most}.`) } };
}

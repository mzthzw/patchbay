// Takes personal details out of calls, chats, letters and tables, on this machine and before a model sees a word. Each becomes
// a mark, the same for the same person or thing in every file of one reading, so that what happened can still be followed.
// What stood there is not kept anywhere.
//
// No model is used, so this misses some and takes out some it should not. How many of each, on passages it was not written
// from, is in learn/scores/hide.json. In a document (a policy, a price list) names stay, since they say who decides, unless
// the same name is a customer's in another file; numbers, addresses and mail addresses are still taken out.
import { COMMON, EITHER, FAMILY, FIRM, fold, GIVEN, PLACE, TITLE } from "./names.ts";
import type { Hidden, Who } from "./types.ts";

/** One file or conversation, as it is read. Marks are numbered in the order things are met. */
export interface Rough {
  /** Names stay in a document. */
  document?: boolean;
  /** When it took place, to tell an age from a date of birth. */
  on?: string;
  title?: string;
  lines: { words: string; who?: Who; label?: string; /** In step with `columns`. */ cells?: string[] }[];
  columns?: string[];
}
export interface Hid extends Rough { hidden: Partial<Record<Hidden, number>> }

interface Span { from: number; to: number; is: Hidden; /** What makes two the same. */ key: string; note?: string; person?: Person }
interface Person { staff: boolean; full?: string; parts: Set<string>; n?: number }
type Ask = "name" | "date of birth" | "address" | "phone" | "email" | "card" | "account" | "id number";

const D = String.raw`(?<![\p{L}\p{N}])`, E = String.raw`(?![\p{L}\p{N}])`;
const re = (s: string, f = "giu") => new RegExp(s, f);

// ---- numbers

const luhn = (d: string) => { let s = 0; for (let i = 0; i < d.length; i++) { let n = +d[d.length - 1 - i]!; if (i % 2) { n *= 2; if (n > 9) n -= 9; } s += n; } return s % 10 === 0; };
const mod97 = (s: string) => { let r = 0; for (const c of (s.slice(4) + s.slice(0, 4)).toUpperCase()) for (const d of /\d/.test(c) ? c : String(c.charCodeAt(0) - 55)) r = (r * 10 + +d) % 97; return r === 1; };
const weigh = (d: string, w: number[]) => w.reduce((a, x, i) => a + x * +d[i]!, 0);
const pesel = (d: string) => (10 - (weigh(d, [1, 3, 7, 9, 1, 3, 7, 9, 1, 3]) % 10)) % 10 === +d[10]!;
const nhs = (d: string) => { const r = 11 - (weigh(d, [10, 9, 8, 7, 6, 5, 4, 3, 2]) % 11); return (r === 11 ? 0 : r) === +d[9]!; };
const bsn = (d: string) => { const x = d.padStart(9, "0"); return +x !== 0 && (weigh(x, [9, 8, 7, 6, 5, 4, 3, 2]) - +x[8]!) % 11 === 0; };
const cpf = (d: string) => { const one = (n: number) => { const r = (weigh(d, Array.from({ length: n }, (_, i) => n + 1 - i)) * 10) % 11; return (r === 10 ? 0 : r) === +d[n]!; }; return one(9) && one(10); };
const dni = (s: string) => { const m = /^([XYZ]?)(\d{7,8})([A-Z])$/.exec(s); return !!m && "TRWAGMYFPDXBNJZSQVHLCKE"[+(({ X: "0", Y: "1", Z: "2" } as Record<string, string>)[m[1]!] ?? "") * 1e7 % 23 + (+m[2]!) % 23 - 0] !== undefined && "TRWAGMYFPDXBNJZSQVHLCKE"[+((m[1] ? { X: "0", Y: "1", Z: "2" }[m[1] as "X"]! : "") + m[2]) % 23] === m[3]; };
const nir = (d: string) => d.length === 15 && 97 - Number(BigInt(d.slice(0, 13)) % 97n) === +d.slice(13);
const VERD = ["0123456789", "1234067895", "2340178956", "3401289567", "4012395678", "5987604321", "6598710432", "7659821043", "8765932104", "9876543210"], VERP = ["0123456789", "1576283094", "5803796142", "8916043527", "9453126870", "4286573901", "2793806415", "7046913258"];
const aadhaar = (d: string) => { let c = 0; for (let i = 0; i < 12; i++) c = +VERD[c]![+VERP[i % 8]![+d[11 - i]!]!]!; return c === 0; };

/** Numbers told by their own shape, whatever is beside them. */
const SHAPED: { re: RegExp; is: Hidden; ok?(d: string, raw: string): boolean }[] = [
  { re: re(`${D}[A-Z]{2}\\d{2}(?:[ -]?[A-Z\\d]{4}){2,7}(?:[ -]?[A-Z\\d]{1,3})?${E}`, "gu"), is: "account", ok: (d, raw) => mod97(raw.replace(/[^A-Z\d]/gi, "")) },
  { re: re(`${D}\\d(?:[ -]?\\d){12,18}${E}`, "gu"), is: "card", ok: (d) => luhn(d) && /^[2-6]/.test(d) },
  { re: re(`${D}(?!BG|GB|KN|NK|NT|TN|ZZ)[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z] ?\\d{2} ?\\d{2} ?\\d{2} ?[A-D]${E}`), is: "id number" },
  { re: re(`${D}(?!000|666|9)\\d{3}-(?!00)\\d{2}-(?!0000)\\d{4}${E}`), is: "id number" },
  { re: re(`${D}[XYZ]?-?\\d{7,8}-?[A-Z]${E}`, "gu"), is: "id number", ok: (_, raw) => dni(raw.replace(/-/g, "")) },
  { re: re(`${D}[12] ?\\d{2} ?(?:0[1-9]|1[0-2]|[2-9]\\d) ?(?:\\d{2}|2[AB]) ?\\d{3} ?\\d{3} ?\\d{2}${E}`), is: "id number", ok: nir },
  { re: re(`${D}[A-Z]{6}\\d{2}[A-EHLMPR-T]\\d{2}[A-Z]\\d{3}[A-Z]${E}`), is: "id number" },
  { re: re(`${D}\\d{3}\\.\\d{3}\\.\\d{3}-\\d{2}${E}`), is: "id number" },
  { re: re(`${D}[A-Z]{5}\\d{4}[A-Z]${E}`, "gu"), is: "id number" },
  { re: re(`${D}\\d{4} \\d{4} \\d{4}${E}`), is: "id number", ok: aadhaar },
  { re: re(`${D}(?:19|20)?\\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\\d|3[01])[-+]\\d{4}${E}`), is: "id number" },
  { re: re(`${D}(?:0[1-9]|[12]\\d|3[01])(?:0[1-9]|1[0-2])\\d{2}[-+A]\\d{3}[\\dA-Y]${E}`), is: "id number" },
  { re: re(`${D}\\d{3} \\d{3} \\d{4}${E}`), is: "id number", ok: nhs },
  { re: re(`${D}\\d{11}${E}`), is: "id number", ok: (d) => pesel(d) && +d.slice(2, 4) % 20 >= 1 && +d.slice(2, 4) % 20 <= 12 && +d.slice(4, 6) >= 1 && +d.slice(4, 6) <= 31 },
];

/** What the words just before a number say it is. The nearest wins. `keep`: a number that belongs to the company, not to a person. */
const BEFORE: [Hidden | "keep" | "date of birth", RegExp][] = [
  ["keep", /\b(order|invoice|inv|po|purchase order|tracking|parcel|consignment|shipment|ticket|case|booking|reference|ref|claim|quote|quotation|receipt|sku|item|model|serial|product|part|voucher|transaction|bestell(ung|nummer)\w*|rechnung\w*|sendungs?\w*|auftrags?\w*|commande|facture|colis|suivi|dossier|pedido|factura|seguimiento|ordine|fattura|spedizione|bestelling|factuur|zending|zamówieni\w*|faktur\w*|paczk\w*|encomenda|fatura)\b/gi],
  ["card", /\b(cards?|visa|mastercard|amex|debit|cvv2?|cvc|security code|(three|3) digits|expir\w+|kreditkarte\w*|karten?nummer|carte( bancaire)?|tarjeta|carta di credito|creditcard|kart[ayę]|cartão|kort\w*)\b/gi],
  ["account", /\b(sort codes?|account( number| no\.?)?|a\/c|routing( number)?|aba|bsb|iban|bic|swift|bank details|konto(nummer|verbindung)?|blz|bankleitzahl|rib|compte|cuenta( bancaria)?|clabe|conto|rekening(nummer)?|numer konta|konta|conta|agência|transit)\b/gi],
  ["id number", /\b(national insurance|ni number|nino|nhs|chi number|social security|ssn|sin|passport|passeport|pasaporte|passaporto|paspoort|reisepass\w*|paszport\w*|driv(ing|er'?s) licen[cs]e|licen[cs]e number|führerschein\w*|permis|tax (file |id |identification )?(number|id)?|tfn|medicare( number)?|medicaid|steuer-?id\w*|steueridentifikations\w*|sozialversicherungs\w*|versicherten\w*|personalausweis\w*|ausweis\w*|dni|nie|nif|codice fiscale|bsn|burgerservicenummer|pesel|dowod\w*|dowód\w*|cpf|rg|nir|numéro de sécurité sociale|sécurité sociale|carte vitale|personnummer|cpr(-nummer)?|pps(n| number)?|aadhaar|pan( card| number)?|identity (card|number)|id (card|number)|curp|member(ship)? (number|id)|patient (number|id)|policy number|policyholder number|insurance (number|id))\b/gi],
  ["phone", /\b(phone|mobile|cell(phone)?|telephone|tel|landline|call me|ring me|reach me|text me|call (him|her|us) (back )?on|contact number|whatsapp|(best|good) number|number (is|to|for me)|my number|my number's|telefon\w*|handy\w*|rufnummer|erreichbar|téléphone|portable|numéro( de)? (portable|téléphone)|joindre|móvil|teléfono|cellulare|telefono|cell\.?|telefoonnummer|mobiel|nummer|numer telefonu|komórk\w*|telemóvel|celular|telefone|fax)\b/gi],
  ["date of birth", /\b(date of birth|d\.?o\.?b\.?|born|birth ?da(y|te)|birthday|geburtsdatum|geboren|geb\.|née?( le)?|date de naissance|fecha de nacimiento|nacid[oa]|nací|data di nascita|nat[oa] il|geboortedatum|data urodzenia|urodzon\w*|data de nascimento|nascid[oa]|nasci|född|født|fødselsdato|födelsedatum)(?![\p{L}])/giu],
];

/** What a question asks for, so that an answer with nothing beside it is still known for what it is. */
const ASKS: [Ask, RegExp][] = [
  ["date of birth", /\b(date of birth|d\.?o\.?b\.?|birth ?date|birthday|when were you born|geburtsdatum|geboren|date de naissance|fecha de nacimiento|data di nascita|geboortedatum|data urodzenia|data de nascimento)\b/i],
  ["address", /\b(address|post ?code|zip( code)?|where (do|are) you (live|based)|where (should|shall|can) (we|i) (send|deliver)|house number|street|first line|adresse|anschrift|postleitzahl|wohnen sie|code postal|habitez|dirección|código postal|indirizzo|cap\b|adres|postcode|kod pocztowy|endereço|morada|código postal)\b/i],
  ["email", /\b(e-?mails?|mail address|correo|courriel|mailadresse|e-mailadres)\b/i],
  ["card", /\b(card number|long number|card details|expiry|security code|cvv|cvc|(last|final) (four|4)( digits)?|kartennummer|numéro de carte|número de (la )?tarjeta)\b/i],
  ["account", /\b(sort code|account number|bank details|iban|routing number|kontonummer|bankverbindung|numéro de compte|número de cuenta|rekeningnummer)\b/i],
  ["id number", /\b(national insurance|ni number|nhs number|social security|passport|licen[cs]e number|tax (id|number)|identity|member(ship)? (number|id)|patient number|medicare|steuer|versicherten|dni|nie|codice fiscale|bsn|pesel|cpf|sécurité sociale|personnummer|pps)\b/i],
  ["phone", /\b(phone|mobile|telephone|contact number|(best|good) number|number (to|we can|i can) (call|reach)|call you (back )?on|telefonnummer|handynummer|rückruf|erreichen|numéro de téléphone|vous joindre|teléfono|numero di telefono|telefoonnummer|numer telefonu|telefone)\b/i],
  ["name", /\b((your|the|full|first|last|sur|account holder'?s?|patient'?s?|customer'?s?) ?names?\b(?! of the (product|item|shop|company|medic))|who am i (speaking|talking) (to|with)|who('s| is) (calling|speaking)|ihren? namen?|wie heißen sie|mit wem spreche|votre nom|à qui ai-je|su nombre|cómo se llama|con quién hablo|il suo nome|come si chiama|uw naam|met wie spreek|pana? imię|nazwisko|seu nome|como se chama)/i],
];

const DIGIT: Record<string, string> = { zero: "0", oh: "0", o: "0", nought: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9",
  null: "0", eins: "1", zwei: "2", zwo: "2", drei: "3", vier: "4", fünf: "5", sechs: "6", sieben: "7", acht: "8", neun: "9", zéro: "0", un: "1", deux: "2", trois: "3", quatre: "4", cinq: "5", sept: "7", huit: "8", neuf: "9",
  cero: "0", uno: "1", dos: "2", tres: "3", cuatro: "4", cinco: "5", seis: "6", siete: "7", ocho: "8", nueve: "9", nul: "0", een: "1", twee: "2", drie: "3", vijf: "5", zes: "6", zeven: "7", negen: "9" };
const TENS = "ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred";
const SAY = `(?:${Object.keys(DIGIT).join("|")})`;
/** "oh seven seven, double four one": six or more. */
const SPOKEN = re(`${D}(?:(?:double|triple|treble) ${SAY}|${SAY}|\\d)(?:[ ,.-]+(?:(?:double|triple|treble) ${SAY}|${SAY}|\\d(?!\\d*[.:]\\d))){4,}${E}`);
const spokenDigits = (s: string) => fold2(s).replace(/(double|triple|treble) (\S+)/g, (_, n: string, d: string) => `${d} `.repeat(n === "double" ? 2 : 3)).split(/[ ,.-]+/).map((w) => DIGIT[w] ?? (/^\d$/.test(w) ? w : "")).join("");
const fold2 = (s: string) => s.toLowerCase();

const MONTHS = String.raw`(?:jan(?:uary|uar|vier|eiro)?|feb(?:ruary|ruar)?|f[ée]vr(?:ier)?|mar(?:ch|s|zo|ço)?|märz|maart|apr(?:il|ile)?|avr(?:il)?|abril|may|mai|mei|mayo|maio|maggio|jun(?:e|i|io|ho)?|juin|giugno|jul(?:y|i|io|ho)?|juil(?:let)?|luglio|aug(?:ust|ustus)?|ao[uû]t|agosto|sep(?:t(?:ember|embre|iembre)?)?|settembre|setembro|o[ck]t(?:ober|obre|ubre)?|ottobre|outubro|nov(?:ember|embre|iembre)?|novembro|de[cz](?:ember|iembre|embro)?|d[ée]c(?:embre)?|dicembre|enero|febrero|gennaio|febbraio|fevereiro|styczeń|stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|września|października|listopada|grudnia)`;
const ORD = String.raw`(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|twenty[ -]\w+|thirtieth|thirty[ -]first)`;
const YEARSAID = String.raw`(?:(?:nineteen|twenty|two thousand(?: and)?)(?:[ -](?:oh[ -])?(?:${TENS}|${SAY}))*|['’]?\d{2,4})`;
const DATES = [
  re(`${D}\\d{1,2}(?:st|nd|rd|th)?[./ -]+(?:of )?(?:the )?\\d{1,2}(?:st|nd|rd|th)?[./ -]+(?:of )?(?:19|20)?\\d{2}${E}`), re(`${D}(?:19|20)\\d{2}[./-]\\d{1,2}[./-]\\d{1,2}${E}`),
  re(`${D}(?:the )?(?:\\d{1,2}(?:st|nd|rd|th|\\.|er|º)?|${ORD}) ?(?:of |de |di )?${MONTHS}\\.?,? ?(?:de |del )?${YEARSAID}${E}`), re(`${D}${MONTHS}\\.? (?:the )?(?:\\d{1,2}(?:st|nd|rd|th)?|${ORD}),? ${YEARSAID}${E}`), re(`${D}(?:19|20)\\d{2}${E}`),
];

// ---- addresses

const CAP = String.raw`(?:St\. ?)?\p{Lu}[\p{L}\p{M}'’-]*`, NUM = String.raw`\d{1,5}(?:[ -]?[a-zA-Z](?![\p{L}]))?(?:[-/]\d{1,4}[a-zA-Z]?)?`;
const CITY = String.raw`(?:${CAP}(?:[ -](?:${CAP}|am|an der|de|di|del|la|le|les|sur|en|upon|on|in|bei|den|do|da|the|under))*(?:[ -]${CAP})?)`;
const UKPC = String.raw`(?:GIR ?0AA|[A-PR-UWYZ](?:\d{1,2}|[A-HK-Y]\d{1,2}|\d[A-HJKPSTUW]|[A-HK-Y]\d[ABEHMNPRV-Y]) ?\d[ABD-HJLNP-UW-Z]{2})`, EIR = String.raw`(?:[AC-FHKNPRTV-Y]\d[\dW] ?[\dAC-FHKNPRTV-Y]{4})`, CAPC = String.raw`(?:[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z] ?\d[ABCEGHJ-NPRSTV-Z]\d)`;
const ROADS = String.raw`(?:Street|Str?\.?|Road|Rd\.?|Lane|Ln\.?|Avenue|Ave\.?|Drive|Dr\.?|Close|Court|Ct\.?|Crescent|Cres\.?|Terrace|Gardens|Grove|Hill|Park|Place|Pl\.?|Square|Sq\.?|Way|Row|Mews|Walk|Rise|View|Parade|Wharf|Boulevard|Blvd\.?|Highway|Hwy\.?|Parkway|Pkwy\.?|Circle|Cir\.?|Trail|Green|Quay|Esplanade|Bypass|Fold|Croft|Meadows?|Vale|Nagar|Marg|Chowk|Colony)`;
const TAIL = String.raw`(?:,? (?:Apt|Apartment|Flat|Unit|Suite|Ste|#)\.? ?[\w-]{1,5})?`;
const FRONT = String.raw`(?:(?:Flat|Apartment|Apt|Unit|Suite|House|Block|Floor|Room|Plot) (?:No\.? ?)?[\w-]{1,5},? ?(?:${CAP}(?: ${CAP}){0,2} (?:House|Court|Tower|Lodge|Mansions|Apartments|Building),? ?)?)?`;
const ADDRESSES = [
  // 14 Larkfield Road, Leeds, LS6 2QA; 2208 Pine Hollow Drive, Apt 4B, Dayton, OH 45402; 7 Kestrel Way, Wanaka 9305
  re(`${D}${FRONT}${NUM},? (?:[NSEW]\\.? |North |South |East |West |Upper |Lower |Old |New |The )?${CAP}(?: ${CAP}){0,3} ${ROADS}${E}\\.?${TAIL}(?:,? ${CITY}){0,3}(?:,? (?:[A-Z]{2,3} )?(?:${UKPC}|${EIR}|${CAPC}|\\d{5}(?:-\\d{4})?|\\d{4}|\\d{6}))?`, "gu"),
  re(`${D}${NUM} (?:the )?[a-z]+(?: [a-z]+)? (?:street|road|lane|avenue|drive|close|crescent|terrace|gardens|grove|boulevard|court|mews)${E}`, "gu"),
  // Lindenstraße 14, 50674 Köln; Am Alten Markt 3; 1010 Wien
  re(`${D}(?:${CAP}[ -])?(?:${CAP}-)*\\p{Lu}?[\\p{L}-]*(?:straße|strasse|str\\.|weg|platz|allee|gasse|ring|damm|ufer|straat|laan|plein|gracht|kade|singel|dreef|gatan|vägen|gade|vej|veien|gata|katu|tie) ${NUM}${E}(?:,? (?:(?:DE?|A|CH|NL|B|S|DK|N)-)?\\d{3} ?\\d{1,2}(?: ?[A-Z]{2}${E})?,? ${CITY})?(?:,? ${CITY})?`, "gu"),
  re(`${D}(?:Am|An der|Auf der|Im|In der|Zum|Zur|Unter den) ${CAP}(?: ${CAP})? ${NUM}${E}(?:,? \\d{4,5} ${CITY})?`, "gu"),
  // 12 bis, rue des Tanneurs, 69007 Lyon
  re(`${D}(?:${NUM}(?: ?(?:bis|ter|quater))?,? )?(?:[Rr]ue|[Aa]venue|[Bb]oulevard|[Bb]d|[Pp]lace|[Cc]hemin|[Ii]mpasse|[Aa]llée|[Qq]uai|[Cc]ours|[Rr]oute|[Ss]quare) (?:(?:de la|de l['’]|du|des|de|d['’]|aux?|la|le|les|l['’]) ?)?${CAP}(?:[ -](?:${CAP}|de|du|des|la|le|et))*${CAP.slice(0, 0)}(?:,? \\d{2} ?\\d{3},? ${CITY})?`, "gu"),
  // Calle de Alcornoque 27, 3º B, 28012 Madrid; Via dei Mille 8, 20121 Milano; Rua das Amoreiras, 41, 1250-023 Lisboa
  re(`${D}(?:Calle|C/|Avenida|Avda\\.?|Av\\.|Plaza|Pza\\.?|Paseo|Camino|Carrer|Ronda|Via|Viale|Piazza|Piazzale|Corso|Largo|Vicolo|Rua|R\\.|Travessa|Praça|Alameda|Estrada|ul\\.|ulica|al\\.|aleja|os\\.|pl\\.) ?(?:(?:de la|de los|de las|del|de|dei|degli|delle|della|dello|di|da|das|do|dos|san|santa|ks\\.|św\\.) ?)*${CAP}(?:[ -](?:${CAP}|de|del|la|y|e|dei|di|da|do|das|dos)){0,4},? ?(?:n\\.?[ºo°]\\.? ?)?${NUM}${E}(?:,? ?\\d{1,2}[.ºª°]+ ?(?:[A-Za-z]{1,4}\\.?${E})?)?(?:/\\d+)?(?:,? ?(?:m\\.|lok\\.) ?\\d+)?(?:,? (?:\\d{5}|\\d{2}-\\d{3}|\\d{4}-\\d{3}|\\d{5}-\\d{3}),? ${CITY})?(?:,? ${CITY})?`, "gu"),
  re(`${D}P\\.? ?O\\.? Box \\d+(?:,? ${CITY})?(?:,? (?:[A-Z]{2} )?(?:${UKPC}|\\d{4,6}))?`, "giu"),
  // 90210 with its state, and codes with letters, which stand alone
  re(`${D}(?:${CITY},? )?(?:A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY]) \\d{5}(?:-\\d{4})?${E}`, "gu"),
  re(`${D}${UKPC}${E}`), re(`${D}${EIR}${E}`, "gu"), re(`${D}${CAPC}${E}`, "gu"), re(`${D}\\d{4} ?[A-Z]{2}(?:,? ${CITY})${E}`, "gu"),
];

// ---- health

const ILL: [string, string][] = [
  ["condition", "diabet\\w+|type (?:1|2|one|two) diabetes|asthma\\w*|epilep\\w+|cancer|tumou?r|leuka?emia|lymphoma|melanoma|carcinoma|arthritis|rheumat\\w+|osteoporosis|fibromyalgia|multiple sclerosis|parkinson\\S*|alzheimer\\S*|dementia|depression|depressed|anxiety disorder|bipolar|schizophreni\\w+|adhd|autis\\w+|ptsd|ocd|anorexi\\w+|bulimi\\w+|hiv|hepatitis|aids(?= )|crohn\\S*|colitis|coeliac|celiac|ibs|eczema|psoriasis|lupus|endometriosis|pcos|hypertension|high blood pressure|heart (?:condition|disease|failure|attack|murmur)|angina|arrhythmia|atrial fibrillation|a stroke|copd|emphysema|bronchitis|pneumonia|tuberculosis|sleep apnoea|kidney (?:disease|failure|stones?)|gallstones|cirrhosis|thyroid(?:ism)?|hypothyroidism|anaemi[ac]|anemi[ac]|glaucoma|cataracts?|migraines?|sciatica|scoliosis|slipped disc|hernia|shingles|chlamydia|herpes|gonorrh\\w+|syphilis|miscarriage|pregnan\\w+|menopaus\\w+|infertil\\w+|(?:peanut|nut|penicillin|latex|egg|dairy) allergy|allergic to \\w+|concussion|fractur\\w+|broken (?:arm|leg|wrist|ankle|hip|rib|foot|collarbone)|torn ligament\\w*|alcoholi\\w+|addict(?:ed|ion)|disabilit\\w+|disabled|wheelchair|terminally ill|covid(?:-19)?|chickenpox|measles|tonsillitis|appendicitis|abscess|gingivitis|root canal|diabetes|diabetiker\\w*|krebs\\w*|asthme|diabétique|cancer du \\w+|schwanger|enceinte|embarazada|incinta|zwanger|w ciąży|grávida|hipertensión|bluthochdruck|cukrzyc\\w+|astma|suikerziekte|kanker|raka|depresión|dépression|depressie|zawał|infarto|herzinfarkt|epilepsie|epilepsia|migräne|demencia|demenz"],
  ["symptom", "chest pains?|shortness of breath|short of breath|breathless\\w*|palpitations|dizz(?:y|iness)|faint(?:ed|ing)|seizures?|vomit\\w*|nausea|diarrh?oea|constipation|bleeding|blood in (?:my|his|her) \\w+|a lump|lump (?:in|on) \\w+(?: \\w+)?|rash|swelling|swollen \\w+|numbness|tingling|back pain|knee pain|stomach (?:pain|ache)s?|abdominal pain|headaches?|toothache|earache|sore throat|high temperature|fever\\w*|hallucinat\\w+|panic attacks?|suicidal|self[- ]harm\\w*|insomnia|can't sleep|blurred vision|incontinen\\w+|cramps|brustschmerzen|kopfschmerzen|rückenschmerzen|zahnschmerzen|fieber|douleurs? (?:à|dans|au) \\w+(?: \\w+)?|mal (?:à la|au|aux) (?:tête|dos|dents|ventre|gorge)|fièvre|dolor de \\w+|fiebre|mal di \\w+|febbre|hoofdpijn|rugpijn|kiespijn|koorts|ból \\w+|gorączk\\w+|dor de \\w+|febre"],
  ["medicine", "insulin|metformin|warfarin|statins?|atorvastatin|simvastatin|amlodipine|ramipril|lisinopril|losartan|bisoprolol|metoprolol|omeprazole|lansoprazole|levothyroxine|sertraline|citalopram|escitalopram|fluoxetine|prozac|venlafaxine|mirtazapine|amitriptyline|diazepam|valium|lithium|quetiapine|olanzapine|risperidone|methadone|morphine|codeine|tramadol|oxycodone|fentanyl|gabapentin|pregabalin|naproxen|ibuprofen|paracetamol|amoxicillin|penicillin|doxycycline|ciprofloxacin|antibiotics|prednisolone|steroids|inhaler|salbutamol|ventolin|epipen|methotrexate|humira|adalimumab|ozempic|wegovy|semaglutide|viagra|sildenafil|contraceptive pill|the (?:mini-?)?pill|hrt|antidepressants?|chemo(?:therapy)?|radiotherapy|dialysis|blood thinners?|beta ?blockers?|ritalin|concerta|antidepressiva|insuline|insulina|cortison|pilule|anticonceptie\\w*|antibiotika|antibiótico|antibiotyk\\w*"],
  ["treatment", "(?:hip|knee) replacement|(?:heart|bypass|brain|spinal|cataract|open[- ]heart) surgery|hysterectomy|mastectomy|vasectomy|abortion|termination of (?:my|the) pregnancy|ivf|biopsy|colonoscopy|endoscopy|mammogram|smear test|mri(?: scan)?|ct scan|x-?rays?|ultrasound|blood tests?|sti (?:test|check)|hiv test|catheter|pacemaker|stent|transplant|physiotherapy|counselling|psychiatrist|psychiatric \\w+|psychotherapy|rehab|detox|operation on (?:my|his|her) \\w+|operated on|sectioned"],
];
/** Words for health that also mean something else need a person beside them. */
const MAYBE = /^(bleeding|swelling|cramps|rash|cancer|disabled|broken \w+|x-?rays?|operated on|numbness|addict\w*|catheter|steroids|blood tests?|physiotherapy|headaches?|a stroke|fever\w*|swollen \w+|lithium|the pill|insulin|root canal|pregnan\w+|depressed|wheelchair|faint\w*|raka|astma)$/i;
const BODY = /\b(i|i'm|i've|my|me|he|she|his|her|he's|she's|son|daughter|wife|husband|mum|mother|dad|father|baby|child|partner|patient|taking|diagnosed|suffer\w*|on|had|have|has|got|ich|mein\w*|je|j'ai|mon|ma|mi|tengo|mio|mia|ho|ik|mijn|mam|mój|meu|minha|tenho)\b/i;
const HEALTH = ILL.map(([kind, words]) => ({ kind, re: re(`${D}(?:${words})${E}`) }));

// ---- names

const WORD = /[\p{L}][\p{L}\p{M}]*(?:['’-][\p{L}\p{M}]+)*/gu;
const PARTICLE = /^(de|del|della|di|da|dos|das|van|von|der|den|ter|ten|la|le|el|al|bin|ibn|binti|zu|af|av|mac|o|du|y|e)$/i;
const APART = /^( |\. |-| ?["“(]|["”)] )$/;
const NATION = /^(english|british|german|french|spanish|polish|italian|dutch|sure|sorry|afraid|happy|worried|interested|glad|calling|looking|trying|just|not|very|really|so|still|also|going|having|unable|able|aware|based|self|currently|ringing|writing|contacting|speaking)$/;
interface Token { t: string; f: string; from: number; to: number; cap: boolean }
function tokens(s: string): Token[] { return [...s.matchAll(WORD)].map((m) => ({ t: m[0], f: fold(m[0].replace(/['’]s$/, "")), from: m.index, to: m.index + m[0].replace(/['’]s$/, "").length, cap: /^\p{Lu}/u.test(m[0]) })); }

const HELLO = String.raw`(?:hi|hello|hey|dear|morning|good (?:morning|afternoon|evening)|hallo|guten (?:morgen|tag|abend)|sehr geehrte[r]?|liebe[r]?|bonjour|bonsoir|ch[eè]re?|hola|buen[oa]s (?:d[ií]as|tardes)|estimad[oa]|querid[oa]|buongiorno|ciao|gentile|car[oa]|beste|geachte|goede(?:morgen|middag)|dag|dzień dobry|cześć|szanown[ay]|olá|bom dia|boa tarde|prezad[oa]|hej|hei)`;
/** The words before a name that say a name comes next. `sure`: whatever comes next, if it could be a name at all. */
const CUES: { re: RegExp; sure: boolean; self?: true }[] = [
  { re: re(`${D}(?:my (?:full |first |last |sur ?)?name(?:'s| is| was)|the name(?:'s| is)|name's|name is|names? ?[:=]|i am called|i'm called|it's under|(?:booked|account|order|booking|appointment|parcel|registered|it's|is) (?:is )?(?:under|in) (?:the name(?: of)?|my (?:wife|husband|partner|mum|dad)'s name,?)|in the name of|under the name(?: of)?|ich hei(?:ß|ss)e|mein name ist|auf den namen|je m'appelle|mon nom est|au nom de|me llamo|mi nombre es|soy|a nombre de|mi chiamo|il mio nome è|a nome(?: di)?|sono|ik heet|mijn naam is|op naam van|nazywam się|mam na imię|na nazwisko|meu nome é|me chamo|chamo-me|em nome de|jag heter|jeg heter|jeg hedder)[ ,:]+`), sure: true, self: true },
  { re: re(`${D}(?:you(?:'re| are)|you’re) (?:speaking|through|talking) (?:to|with) `), sure: true },
  { re: re(`${D}(?:i'm|i am|this is|it's|it is|hier ist|hier spricht|ich bin|c'est|ici|je suis|habla|le habla|le atiende|sono|parla|u spreekt met|met|ik ben|z tej strony|mówi|aqui é|fala|det är|det er) `), sure: false, self: true },
  { re: re(`${D}(?:my|his|her|our|their|the) (?:late |ex-?|eldest |youngest |older |younger |little |new )?(?:husband|wife|partner|son|daughter|mum|mom|mother|dad|father|brother|sister|boyfriend|girlfriend|fianc[ée]e?|nan|gran(?:dmother|dfather|dad|ny)?|uncle|aunt(?:ie)?|cousin|neighbour|neighbor|flatmate|housemate|carer|assistant|manager|colleague|boss|foreman|landlord|landlady|tenant|friend|guarantor|site manager|stepson|stepdaughter|twin),? (?:is |called |named )?`), sure: false },
  { re: re(`${D}(?:meine?[mnr]? (?:mann|frau|sohn|tochter|mutter|vater|bruder|schwester|nachbar(?:in)?)|mon (?:mari|fils|père|frère|voisin)|ma (?:femme|fille|mère|sœur|voisine)|mi (?:marido|mujer|esposa|esposo|hijo|hija|madre|padre|hermano|hermana|vecin[oa])|mio (?:marito|figlio|padre|fratello)|mia (?:moglie|figlia|madre|sorella)|mijn (?:man|vrouw|zoon|dochter|moeder|vader|buurman)|mój (?:mąż|syn|brat)|moja (?:żona|córka|siostra)|meu (?:marido|filho|pai)|minha (?:mulher|esposa|filha|mãe)) `), sure: false },
  { re: re(`${D}(?:spoke (?:to|with)|speak (?:to|with)|speaking (?:to|with)|talked to|ask for|asked for|signed (?:for )?by|signature of|deliver(?:ed)? to|addressed to|patient|customer|client|account holder|cardholder|borrower|tenant|payable to|attn\\.?:?|attention:?|c/o|contact:?|regards,?|thanks,?|thank you,?|cheers,?|sincerely,?|faithfully,?|wishes,?|grüßen?,?|cordialement,?|saludos,?|groet(?:en)?,?|saluti,?|pozdrawiam,?|cumprimentos,?|for|from|with|by|to|told|called|named|by the name of|für|von|pour|para|per|voor|dla|od)[ \n]+`), sure: false },
];

/** Whether these are ordinary words here: seen in small letters somewhere, or in the list. */
class Words {
  private small = new Set<string>();
  add(s: string): void { for (const m of s.replace(/\S+@\S+/g, " ").matchAll(WORD)) if (/^\p{Ll}/u.test(m[0])) this.small.add(fold(m[0])); }
  common(f: string): boolean { return COMMON.has(f) || (this.small.has(f) && !GIVEN.has(f) && !FAMILY.has(f)); }
}

/** A name beginning at token i, or nothing. `sure`: told by what stands before it. */
function nameAt(ts: Token[], i: number, s: string, sure: boolean, words: Words, german: boolean, small: boolean): number {
  let j = i, solid = 0, unknown = 0;
  while (j < ts.length && j - i < 5) {
    const t = ts[j]!, gap = j > i ? s.slice(ts[j - 1]!.to, t.from) : "";
    if (j > i && !(/^( |-|\. )$/.test(gap) || (gap === "’" || gap === "'"))) break;
    if (j > i && /^\. $/.test(gap) && ts[j - 1]!.t.length > 1) break;
    if (j > i && PARTICLE.test(t.t) && ts[j + 1] && (ts[j + 1]!.cap || small) && !words.common(ts[j + 1]!.f) || (j > i && PARTICLE.test(t.t) && PARTICLE.test(ts[j + 1]?.t ?? "") && ts[j + 2]?.cap)) { j++; continue; }
    if (FIRM.has(t.f) || (PLACE.has(t.f) && j > i && !FAMILY.has(t.f))) return 0;
    const given = GIVEN.has(t.f) || t.f.split("-").every((x) => GIVEN.has(x)), family = FAMILY.has(t.f), initial = t.t.length === 1 && t.cap && j > i;
    if (!t.cap && !(small && (given || family || sure))) break;
    if (initial) { j++; continue; }
    if (words.common(t.f) && !(given && t.cap && (sure || solid)) ) break;
    if (given && !(EITHER.has(t.f) && small && !sure)) solid++; else if (family) solid++; else { if (small && !sure) break; unknown++; }
    j++;
  }
  while (j > i && (PARTICLE.test(ts[j - 1]!.t) || ts[j - 1]!.t.length === 1)) j--;
  if (j === i) return 0;
  const n = j - i, first = ts[i]!;
  // Followed by "& Sons", "Ltd", "Street", "Bank": a firm or a place.
  const next = ts[j];
  if (next && /^( |, | & | and )$/.test(s.slice(ts[j - 1]!.to, next.from)) && (FIRM.has(next.f) || (/^ $/.test(s.slice(ts[j - 1]!.to, next.from)) && next.cap && PLACE.has(next.f)))) return 0;
  if (/^&/.test(s.slice(ts[j - 1]!.to).trimStart())) return 0;
  if (sure) return n === 1 && NATION.test(first.f) ? 0 : j;
  if (solid && !(n === 1 && EITHER.has(first.f))) return j;
  // Two or three capitals nobody knows, after a word that is often before a person. German puts capitals on every noun.
  return !german && n >= 2 && n <= 3 && !small && unknown <= 2 && (solid > 0 || unknown === n) ? -j : 0;
}

const GERMAN = /\b(ich|und|der|die|das|nicht|ist|sie|mit|für|bitte|eine[nmr]?|wir)\b/gi;

export interface Options { /** Persons already known by name, as the page's own settings give them. */ staff?: string[] }

/** All the files of one reading at once, since a name learned in one is known in all. */
export function hide(files: Rough[], options: Options = {}): Hid[] {
  const words = new Words(), counts = new Map<string, number>(), next = new Map<Hidden, number>();
  // A transcript without capitals says nothing about which words are names.
  const flat = (f: Rough) => { const talk = f.lines.map((l) => l.words).join(" "); return !f.document && (talk.match(/\p{Lu}/gu)?.length ?? 0) < talk.length / 400; };
  for (const f of files) if (!flat(f)) for (const l of f.lines) words.add(l.words);
  const people: Person[] = [], byFull = new Map<string, Person>(), staffBy = new Map<string, Person>();
  const known = files.map(() => new Map<string, Person>());
  for (const s of options.staff ?? []) person(-1, s, true);

  function person(file: number, name: string, staff: boolean): Person | undefined {
    const ps = tokens(name).map((t) => t.f).filter((f) => !PARTICLE.test(f)), here = known[file], long = ps.filter((p) => p.length > 1);
    if (!long.length) return undefined;
    const full = long.length > 1 ? long.join(" ") : undefined;
    let p = full ? byFull.get(full) : undefined;
    if (!p) for (const x of long) { const q = here?.get(x); if (q && (!full || !q.full || q.full === full || long.every((y) => q.parts.has(y)))) { p = q; break; } }
    if (!p && staff && !full) p = staffBy.get(long[0]!);
    if (!p) people.push((p = { staff, parts: new Set() }));
    for (const x of long) { p.parts.add(x); if (here && !(here.has(x) && here.get(x) !== p && !full)) here.set(x, p); }
    if (full && !p.full) { p.full = full; byFull.set(full, p); }
    if (staff && long[0]) { if (!staffBy.has(long[0])) staffBy.set(long[0], p); p.staff = true; }
    return p;
  }

  // First every name that something beside it gives away; then the same names wherever they stand.
  const notes = files.map((f, i) => {
    const german = (f.lines.map((l) => l.words).join(" ").match(GERMAN)?.length ?? 0) > f.lines.length * 0.7;
    const small = flat(f);
    const columns = f.columns?.map(columnIs) ?? [];
    const found: { line: number; from: number; to: number; staff: boolean; full: boolean }[] = [];
    const see = (line: number, from: number, to: number, staff: boolean) => { if (to > from) found.push({ line, from, to, staff, full: /\S[ -]\S/.test(f.lines[line]!.words.slice(from, to)) }); };
    if (!f.document) for (const [label, who] of new Map(f.lines.filter((l) => l.label && !labelIsNobody(l.label)).map((l) => [l.label!, l.who] as const))) person(i, label.replace(/<[^>]*>|\S+@\S+/g, " ").replace(/[|(\[].*$/, ""), who === "staff");
    f.lines.forEach((l, k) => {
      if (f.document && !l.cells) return;
      if (l.cells) { cellNames(l.cells, columns, (from, to, staff) => see(k, from, to, staff)); if (f.document && !l.cells.some((c) => c.length > 80)) return; }
      const s = l.words, ts = tokens(s), staffSays = l.who === "staff";
      for (const m of s.matchAll(re(`${D}${TITLE}\\.? `, "gu"))) { const a = ts.findIndex((t) => t.from >= m.index + m[0].length); if (a >= 0 && ts[a]!.from === m.index + m[0].length && (ts[a]!.cap || small) && !words.common(ts[a]!.f) || (a >= 0 && ts[a]!.cap && FAMILY.has(ts[a]!.f))) { let e = a + 1; while (ts[e] && e - a < 3 && ts[e]!.cap && s.slice(ts[e - 1]!.to, ts[e]!.from) === " " && !words.common(ts[e]!.f) && !FIRM.has(ts[e]!.f)) e++; see(k, ts[a]!.from, ts[e - 1]!.to, false); } }
      for (const c of CUES) for (const m of s.matchAll(c.re)) {
        const at = m.index + m[0].length, a = ts.findIndex((t) => t.from === at);
        if (a < 0) continue;
        const e = nameAt(ts, a, s, c.sure, words, german, small), end = Math.abs(e);
        // "Hannah here", "this is Hannah from": said of oneself.
        const own = c.self && /^,? ?(here|speaking|calling|from|at|with|in|hier|von|à l'appareil|al habla|de)\b/i.test(s.slice(ts[Math.max(end, a + 1) - 1]!.to));
        if (e > 0 || (e < 0 && (c.sure || own || !c.self))) see(k, ts[a]!.from, ts[end - 1]!.to, staffSays && !!c.self);
        else if (own && !words.common(ts[a]!.f) && (ts[a]!.cap || small)) see(k, ts[a]!.from, ts[a]!.to, staffSays);
      }
      for (const m of s.matchAll(re(`(?:^|[\\n.!?] ?)${HELLO},? (?:${TITLE}\\.? )?`))) { const a = ts.findIndex((t) => t.from === m.index + m[0].length); if (a < 0) continue; const e = nameAt(ts, a, s, false, words, german, small); if (e) see(k, ts[a]!.from, ts[Math.abs(e) - 1]!.to, l.who === "customer"); else if (ts[a]!.cap && !words.common(ts[a]!.f) && /^\s*[,!.\n]/.test(s.slice(ts[a]!.to))) see(k, ts[a]!.from, ts[a]!.to, l.who === "customer"); }
      // A name on a line of its own at the end of a letter.
      const sign = /(?:^|\n)[ \t]*([\p{Lu}][\p{L}'’.-]*(?: [\p{Lu}][\p{L}'’.-]*){0,3})[ \t]*(?:\n[\s\S]{0,160})?$/u.exec(s);
      if (sign && /\n/.test(s)) { const from = sign.index + sign[0].indexOf(sign[1]!), a = ts.findIndex((t) => t.from === from), e = a < 0 ? 0 : nameAt(ts, a, s, false, words, german, small); if (e) see(k, from, ts[Math.abs(e) - 1]!.to, staffSays); }
      // Thanks, name.  /  Right, name,
      for (const m of s.matchAll(/(?:^|[.,!?] )(?:thanks|thank you|ok(?:ay)?|right|sorry|bye|goodbye|cheers|perfect|great|lovely|no problem|danke|merci|gracias|grazie|bedankt|dziękuję|obrigad[oa]),? (?=\p{L})/giu)) { const a = ts.findIndex((t) => t.from === m.index + m[0].length), e = a < 0 ? 0 : nameAt(ts, a, s, false, words, german, small); if (e > 0 && /^\s*([,.!?]|$)/.test(s.slice(ts[e - 1]!.to))) see(k, ts[a]!.from, ts[e - 1]!.to, l.who === "customer"); }
      for (let a = 0; a < ts.length; a++) {
        const t = ts[a]!;
        if (!(t.cap || small) || !(GIVEN.has(t.f) || (FAMILY.has(t.f) && t.cap) || t.f.includes("-"))) continue;
        const e = nameAt(ts, a, s, false, words, german, small);
        if (e > 0 && (e - a > 1 || !/\b(in|near|to|from|at)$/i.test(s.slice(0, t.from).trimEnd()) || !["florence", "georgia", "sydney", "paris", "milan", "austin", "lincoln", "victoria", "charlotte", "jackson", "chelsea"].includes(t.f))) { see(k, t.from, ts[e - 1]!.to, false); a = e - 1; }
      }
      if (asked(f, k).includes("name")) {
        const skip = /^(it's|its|it|is|yes|yeah|yep|sure|of|course|the|name|my|under|that's|that|would|be|surname|first|last|full|and|um|uh|er|erm|hi|hello|okay|ok|no|i'm|im|this|speaking|please|ja|oui|si|sí|c'est|es|ist|mein|nom|nombre|both|same|as|before|in|for|on|account)$/;
        let a = 0; while (ts[a] && (skip.test(ts[a]!.f) || skip.test(ts[a]!.t.toLowerCase()))) a++;
        if (ts[a] && a < 9) { let e = a; while (ts[e] && e - a < 4 && (e === a || /^[ -]$/.test(s.slice(ts[e - 1]!.to, ts[e]!.from))) && !(COMMON.has(ts[e]!.f) && !GIVEN.has(ts[e]!.f)) && (ts[e]!.cap || e === a || small || ts.length < 7) && !FIRM.has(ts[e]!.f)) e++; if (e > a && !(ts[a]!.t.length === 1)) see(k, ts[a]!.from, ts[e - 1]!.to, false); }
      }
    });
    // Whole names first, so that a given name on its own finds its owner.
    for (const x of [...found].sort((a, b) => +b.full - +a.full)) person(i, f.lines[x.line]!.words.slice(x.from, x.to), x.staff);
    return { found, small };
  });

  /** What the last question asked for, when somebody else answers it here. */
  function asked(f: Rough, k: number): Ask[] {
    const l = f.lines[k]!, before = f.lines[k - 1];
    if (!before || before.cells || (before.who === l.who && before.label === l.label)) return [];
    const q = before.words.split(/(?<=[.!?])\s+/).slice(-3).join(" ");
    return l.words.length > 400 ? [] : ASKS.filter(([, r]) => r.test(q)).map(([a]) => a);
  }

  function spans(f: Rough, i: number, k: number): Span[] {
    const l = f.lines[k]!, s = l.words, out: Span[] = [], asks = f.lines[k]!.cells ? [] : asked(f, k);
    const free = (from: number, to: number) => !out.some((x) => from < x.to && to > x.from);
    const add = (from: number, to: number, is: Hidden, key: string, more: Partial<Span> = {}) => { while (to > from && /[\s,;.]/.test(s[to - 1]!)) to--; if (to > from && free(from, to)) out.push({ from, to, is, key: fold(key).replace(/[^\p{L}\p{N}@.]/gu, "") || key, ...more }); };
    if (l.cells) cellSpans(l.cells, f.columns ?? [], add, f.on);

    for (const m of s.matchAll(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu)) if (!DESK.test(m[0])) add(m.index, m.index + m[0].length, "email", m[0]);
    // "t dot renner at example dot com", spelled or not
    for (const m of s.matchAll(re(`${D}(?:[\\p{L}\\p{N}]+(?:[ -]+(?:dot|punkt|point|punto|underscore|dash|hyphen|minus|\\.)[ -]+|[ .-]))*?[\\p{L}\\p{N}]+ (?:at|@|arobase|arroba|chiocciola|apenstaartje|małpa) [\\p{L}\\p{N}]+(?:[ -](?:[\\p{L}\\p{N}]+))?(?: (?:dot|punkt|point|punto|punt|kropka|ponto) (?:co|com|net|org|uk|ie|de|fr|es|it|nl|pl|pt|br|eu|at|ch|se|dk|no|ca|au|nz|in|io)){1,2}${E}`))) { const from = mailStart(s, m.index, m[0]); add(from, m.index + m[0].length, "email", s.slice(from, m.index + m[0].length).replace(/ (dot|punkt|point|punto|punt|kropka|ponto) /gi, ".").replace(/ (at|arobase|arroba) /i, "@").replace(/[ -]/g, "")); }
    for (const x of SHAPED) for (const m of s.matchAll(x.re)) { const d = m[0].replace(/\D/g, ""); if (!x.ok || x.ok(d, m[0])) if (!(x.is !== "card" && x.is !== "account" && near(s, m.index) === "keep")) add(m.index, m.index + m[0].length, x.is, m[0]); }

    // Dates of birth: beside the words, or in answer to the question.
    const born = asks.includes("date of birth");
    for (const [n, d] of DATES.entries()) for (const m of s.matchAll(d)) {
      const before = s.slice(Math.max(0, m.index - 60), m.index), said = BEFORE.find(([w]) => w === "date of birth")![1];
      said.lastIndex = 0;
      const at = [...before.matchAll(said)].at(-1);
      if (!(born || (at && !/[.!?]\s.*\p{Lu}/u.test(before.slice(at.index + at[0].length)))) || (n === 4 && !at && s.length > 40)) continue;
      const y = yearOf(m[0]), now = +(f.on ?? "").slice(0, 4) || undefined;
      add(m.index, m.index + m[0].length, "date of birth", m[0], y && now && now - y >= 0 && now - y < 120 ? { note: `aged ${age(m[0], y, f.on!)}` } : {});
    }
    for (const r of ADDRESSES) for (const m of s.matchAll(r)) if (!notAddress(m[0], s, m.index)) add(m.index, m.index + m[0].length, "address", m[0]);
    if (asks.includes("address") && !out.some((x) => x.is === "address" && x.to - x.from > 9)) {
      const m = /(?:\d|(?:flat|apartment|unit)\b|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b|\b[a-z](?: [a-z])? (?:\d|one|two|three|four|five|six|seven|eight|nine)\b)[^.?!\n]*/i.exec(s);
      if (m && m[0].length > 2 && !/^\d+ (days?|weeks?|pounds|euros|minutes)/i.test(m[0])) { for (let n = out.length - 1; n >= 0; n--) if (out[n]!.is === "address") out.splice(n, 1); add(m.index, m.index + (/^(.*?)(?:,? (?:and|but|is that|if|please|thanks|thank you|yeah|okay)\b)/i.exec(m[0])?.[1]?.length || m[0].length), "address", m[0]); }
    }
    // Numbers by what stands before them, then by what was asked, then by their look.
    const answers = asks.find((a): a is "card" | "account" | "phone" | "id number" => a === "card" || a === "account" || a === "phone" || a === "id number");
    const number = (from: number, to: number, digits: string, raw: string, spoken = false) => {
      let is: Hidden | "keep" | undefined = near(s, from) ?? answers;
      const plus = /^\(?(\+|00)\d/.test(raw), local = /^\(?0/.test(raw) || (spoken && digits[0] === "0");
      if (is === "date of birth" || (is === "keep" && plus)) is = undefined;
      if (is === "card" && digits.length !== 3 && digits.length !== 4 && digits.length < 12) is = undefined;
      if (is === "account" && digits.length < 5) is = undefined;
      if (is === "id number" && digits.length < 5) is = undefined;
      if (is === "phone" && (digits.length < 6 || digits.length > 15)) is = undefined;
      if (!is && plus && digits.length >= 8 && digits.length <= 15) is = "phone";
      if (!is && local && digits.length >= 9 && digits.length <= 12) is = "phone";
      if (!is && /^\(?[2-9]\d{2}\)?[ .-][2-9]\d{2}[ .-]\d{4}$/.test(raw)) is = "phone";
      if (!is && spoken && digits.length >= 9) is = digits.length >= 15 ? "card" : digits[0] === "0" ? "phone" : "id number";
      if (is && is !== "keep") add(from, to, is, digits);
    };
    for (const m of s.matchAll(re(`(?:\\(?\\+|(?<![\\p{L}\\p{N}.,£$€/#-]))\\(?\\d(?:[ .()/-]{0,3}\\d){2,18}(?![\\p{L}\\p{N}]|[.,:]\\d|\\s?(?:%|GBP|EUR|USD|PLN|euros?|pounds|dollars|days?|hours?))`, "gu"))) { const d = m[0].replace(/\D/g, ""); if (!isDate(m[0]) && free(m.index, m.index + m[0].length)) number(m.index, m.index + m[0].length, d, m[0]); }
    for (const m of s.matchAll(SPOKEN)) { const d = spokenDigits(m[0]); if (d.length >= 5) number(m.index, m.index + m[0].length, d, m[0], true); }
    // Letters and numbers together, after words that say what they are: a passport, a licence.
    for (const m of s.matchAll(re(`${D}(?=[A-Z\\d -]*\\d)[A-Z\\d](?:[ -]?[A-Z\\d]){5,17}${E}`, "gu"))) if ((near(s, m.index) ?? (asks.includes("id number") ? "id number" : undefined)) === "id number") add(m.index, m.index + m[0].length, "id number", m[0]);
    for (const m of s.matchAll(re(`(?<=(?:expir\\w+|valid (?:until|thru)|exp\\.?)(?: date)?(?: is|:)? )(?:0?[1-9]|1[0-2]) ?[/-] ?(?:20)?\\d{2}${E}`))) add(m.index, m.index + m[0].length, "card", m[0]);

    if (!f.document) for (const { kind, re: r } of HEALTH) for (const m of s.matchAll(r)) if (!MAYBE.test(m[0]) || BODY.test(s.slice(Math.max(0, m.index - 40), m.index))) add(m.index, m.index + m[0].length, "health", kind + m[0], { note: kind });

    if (!f.document || l.cells) for (const x of [...notes[i]!.found].sort((a, b) => b.to - b.from - (a.to - a.from))) if (x.line === k) { const p = person(i, s.slice(x.from, x.to), x.staff); if (p) add(x.from, x.to, p.staff ? "staff" : "person", "", { person: p }); }
    // The same names again, wherever they stand.
    if (!f.document || known[i]!.size === 0) {
      const ts = tokens(s), here = known[i]!, small = notes[i]!.small;
      for (let a = 0; a < ts.length; a++) {
        const t = ts[a]!, p = f.document ? undefined : here.get(t.f);
        if (!p || !(t.cap || small) || (words.common(t.f) && !t.cap) || (COMMON.has(t.f) && !(EITHER.has(t.f) && t.cap && !startsSentence(s, t.from)) && !(ts[a + 1] && p.parts.has(ts[a + 1]!.f)))) continue;
        let e = a + 1;
        while (ts[e] && p.parts.has(ts[e]!.f) && /^[ -]$/.test(s.slice(ts[e - 1]!.to, ts[e]!.from))) e++;
        if (ts[e] && ts[e]!.cap && FIRM.has(ts[e]!.f) && e - a === 1) continue;
        add(t.from, ts[e - 1]!.to, p.staff ? "staff" : "person", "", { person: p }); a = e - 1;
      }
      // Whole names learned in other files, in documents too.
      if (f.document) for (let a = 0; a < ts.length - 1; a++) { const p = byFull.get(`${ts[a]!.f} ${ts[a + 1]!.f}`); if (p && !p.staff) add(ts[a]!.from, ts[a + 1]!.to, "person", "", { person: p }); }
    }
    // Spelled out: R-E-N-N-E-R, "R for Romeo, E for Echo"
    if (!f.document) for (const m of s.matchAll(/(?<![\p{L}\p{N}])\p{L}(?:[-.] ?\p{L}|, ?\p{L}(?=[,.\s]|$)| \p{L}(?= \p{L}(?!\p{L})|[,.]|$)){3,}(?![\p{L}])|(?<![\p{L}])\p{L} (?:for|as in|wie|comme|de) \p{L}+(?:,? (?:and )?\p{L} (?:for|as in|wie|comme|de) \p{L}+){2,}/giu)) {
      const letters = / (for|as in|wie|comme|de) /i.test(m[0]) ? [...m[0].matchAll(/(?:^|[ ,])(\p{L}) (?:for|as in|wie|comme|de) /giu)].map((x) => x[1]).join("") : m[0].replace(/[^\p{L}]/gu, "");
      if (letters.length < 3 || (/^[A-Z.]+$/.test(m[0]) && letters.length < 5)) continue;
      const p = known[i]!.get(fold(letters)) ?? person(i, letters, false);
      if (p) add(m.index, m.index + m[0].length, p.staff ? "staff" : "person", "", { person: p });
    }
    return out.sort((a, b) => a.from - b.from);
  }

  function mark(x: Span): string {
    let id: string;
    if (x.person) { x.person.n ??= bump(x.person.staff ? "staff" : "person"); return `[${x.is} ${x.person.n}]`; }
    id = `${x.is} ${x.key}`;
    if (!counts.has(id)) counts.set(id, bump(x.is));
    return x.is === "health" ? `[health: ${x.note} ${counts.get(id)}]` : `[${x.is} ${counts.get(id)}${x.note ? `: ${x.note}` : ""}]`;
  }
  const bump = (is: Hidden) => { const n = (next.get(is) ?? 0) + 1; next.set(is, n); return n; };

  return files.map((f, i) => {
    const hidden: Partial<Record<Hidden, number>> = {}, put = (s: string, xs: Span[]) => { let out = "", at = 0; for (const x of xs) { out += s.slice(at, x.from) + mark(x); at = x.to; hidden[x.is] = (hidden[x.is] ?? 0) + 1; } return out + s.slice(at); };
    const labels = new Map<string, string>();
    const lines = f.lines.map((l, k) => {
      let label = l.label;
      if (label !== undefined && !f.document) {
        if (!labels.has(label)) { const p = labelIsNobody(label) ? undefined : person(i, label.replace(/<[^>]*>|\S+@\S+/g, " ").replace(/[|(\[].*$/, ""), l.who === "staff"); labels.set(label, p ? mark({ from: 0, to: 0, is: p.staff ? "staff" : "person", key: "", person: p }) : /@/.test(label) ? (DESK.test(label) ? label : mark({ from: 0, to: 0, is: "email", key: fold(label) })) : /^\+?[\d ()-]{7,}$/.test(label) ? mark({ from: 0, to: 0, is: "phone", key: label.replace(/\D/g, "") }) : label); }
        label = labels.get(label);
      }
      if (l.cells) {
        // Each cell by itself, then the row again from its cells.
        const cells: string[] = []; let at = 0; const xs = spans(f, i, k);
        for (const c of l.cells) { cells.push(put(c, xs.filter((x) => x.from >= at && x.to <= at + c.length).map((x) => ({ ...x, from: x.from - at, to: x.to - at })))); at += c.length + 3; }
        return { ...l, cells, words: cells.join(" | "), ...(label !== undefined ? { label } : {}) };
      }
      return { ...l, words: put(l.words, spans(f, i, k)), ...(label !== undefined ? { label } : {}) };
    });
    const title = f.title === undefined ? undefined : hideTitle(f.title);
    return { ...f, lines, ...(title !== undefined ? { title } : {}), hidden };

    function hideTitle(t: string): string {
      let s = t;
      for (const [part, p] of [...known[i]!].sort((a, b) => b[0].length - a[0].length)) { const ts = tokens(s).filter((x) => x.f === part && x.cap && !(COMMON.has(x.f) && !GIVEN.has(x.f))); for (const x of ts.reverse()) s = s.slice(0, x.from) + mark({ from: 0, to: 0, is: p.staff ? "staff" : "person", key: "", person: p }) + s.slice(x.to); }
      return bare(s.replace(/(\[(?:person|staff) \d+\])(?: \1)+/g, "$1"));
    }
  });
}

// ---- the small ones

/** Addresses of a desk, not of a person: they say where things go, and stay. */
const DESK = /^(?:.*<)?(?:info|support|help|helpdesk|service|kundenservice|refunds?|returns?|orders?|accounts?|accounts?[._-]?payable|ap|ar|billing|invoices?|payments?|finance|sales|office|bookings?|appointments?|reception|admin|hello|contact|kontakt|claims?|complaints?|collections?|arrears|press|jobs|careers|hr|it|security|privacy|gdpr|dpo|legal|noreply|no-reply|donotreply|team|enquiries|inquiries|customer[._-]?(?:service|care|support)|warehouse|dispatch|purchasing|procurement)@/i;
const labelIsNobody = (l: string) => !/\p{L}{2}/u.test(l) || /^(speaker|channel|participant|sprecher|user)\b/i.test(l) || tokens(l).every((t) => COMMON.has(t.f) && !GIVEN.has(t.f)) || /^(agent|customer|caller|advis[eo]r|staff|support|bot|ivr|patient|receptionist|borrower|supplier|guest|visitor|kunde|kundin|berater(in)?|client|cliente|conseill(er|ère)|agente|klant|medewerker|klient(ka)?|konsultant(ka)?|operator|internal|external|system)( \d+)?$/i.test(l.trim());

function near(s: string, at: number): Hidden | "keep" | undefined {
  // Back to where the sentence began, or 60 letters: the nearest word that names a number.
  const before = s.slice(Math.max(0, at - 60), at).split(/(?<=[!?\n]|[a-z]\.) /i).at(-1)!;
  let best = -1, is: Hidden | "keep" | undefined;
  for (const [what, r] of BEFORE) { r.lastIndex = 0; for (const m of before.matchAll(r)) if (m.index + m[0].length > best) { best = m.index + m[0].length; is = what; } }
  return is;
}
const isDate = (s: string) => /^\d{1,2}[./-]\d{1,2}[./-](?:19|20)?\d{2}$|^(?:19|20)\d{2}[./-]\d{1,2}[./-]\d{1,2}$|^(?:19|20)\d{2}$|^\d{1,2}[.:]\d{2}(?:\s?-\s?\d{1,2}[.:]\d{2})?$|^(?:19|20)\d{2}\s?[-/]\s?(?:19|20)?\d{2}$/.test(s.trim());
const startsSentence = (s: string, at: number) => at === 0 || /[.!?\n]\s*$/.test(s.slice(0, at));
const TENSN: Record<string, number> = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
function yearOf(s: string): number | undefined {
  const four = /(?:19|20)\d{2}/.exec(s); if (four) return +four[0];
  const said = /(nineteen|twenty|two thousand(?: and)?)((?:[ -](?:\p{L}+))*)$/iu.exec(s);
  if (said) { const rest = said[2]!.toLowerCase().split(/[ -]+/).filter(Boolean).reduce((a, w) => a + (TENSN[w] ?? +(DIGIT[w] ?? 0)), 0); return (said[1]!.toLowerCase() === "nineteen" ? 1900 : 2000) + rest; }
  const two = /(\d{2})$/.exec(s); if (two) return +two[1]! > 30 ? 1900 + +two[1]! : 2000 + +two[1]!;
  return undefined;
}
/** Whole years, by the month where the date gives one. */
function age(s: string, y: number, on: string): number { const m = /^\d{1,2}[./ -]+(\d{1,2})[./ -]/.exec(s)?.[1] ?? /^\d{4}[./-](\d{1,2})/.exec(s)?.[1]; return +on.slice(0, 4) - y - (m && +m > +on.slice(5, 7) ? 1 : 0); }
/** Where a spoken mail address begins: after "is", "it's", "to". */
function mailStart(s: string, from: number, m: string): number { const cut = [...m.matchAll(/\b(is|it's|its|to|address|email|mail|yes|yeah|sure|lautet|ist|est|es|è|on|at my|under|and|that's|c'est|auf|an|à|a|al)\b[ ,:]+/gi)].filter((x) => x.index < m.search(/ (at|@|arobase|arroba|chiocciola|apenstaartje|małpa) /i)).at(-1); return from + (cut ? cut.index + cut[0].length : 0); }
/** "5 Working Days Close", "2 Return Way": things with a number and capitals that are not places. */
const notAddress = (m: string, s: string, at: number) => /^\d+ (?:items?|days?|working|boxes|parcels|x)\b/i.test(m) || (/^\d{4} [A-Z]{2}\b/.test(m) && !/^\d{4} ?[A-Z]{2},? \p{Lu}\p{Ll}/u.test(m)) || /(?:£|\$|€|#)$/.test(s.slice(0, at));

type Column = { is: Hidden; staff?: boolean } | undefined;
function columnIs(name: string): Column {
  const n = fold(name).replace(/[_-]+/g, " ").trim();
  if (/\b(company|firm|product|item|file|shop|store|branch|event|plan|supplier|vendor|merchant|platform|campaign|project)\b/.test(n) && !/\bcontact\b/.test(n)) return undefined;
  if (/\b(e ?mail|mail address)\b/.test(n)) return { is: "email" };
  if (/\b(phone|mobile|tel|telephone|cell|fax|telefon|handy)\b/.test(n)) return { is: "phone" };
  if (/\b(address|street|post ?code|zip|postal|adresse|anschrift|plz|direccion|indirizzo|adres)\b/.test(n)) return { is: "address" };
  if (/\b(dob|date of birth|birth ?date|birthday|geburtsdatum)\b/.test(n)) return { is: "date of birth" };
  if (/\b(iban|account (no|number)|sort code|bank account|routing|kontonummer)\b/.test(n)) return { is: "account" };
  if (/\b(card|pan)( (no|number))?$/.test(n)) return { is: "card" };
  if (/\b(ssn|ni number|national insurance|nhs|passport|tax id|national id|id number|licen[cs]e|dni|pesel|bsn|cpf)\b/.test(n)) return { is: "id number" };
  if (/\b(diagnosis|condition|medication|symptoms?|allerg(y|ies))\b/.test(n)) return { is: "health" };
  if (/\b(agent|handler|handled by|advis[eo]r|approver|approved by|decided by|assignee|assigned to|owner|staff|employee|rep|clerk|officer|manager|buyer|clinician|doctor|nurse)( name)?$/.test(n)) return { is: "staff", staff: true };
  if (/^(name|full name|first name|last name|surname|forename|given name|family name|customer|customer name|client|client name|patient|patient name|borrower|borrower name|caller|contact|contact name|account holder|cardholder|requester|tenant|vorname|nachname|nom|prenom|nombre|apellido|cognome|naam|imie|nazwisko|kunde|guest|guest name|member|member name|recipient|payee)$/.test(n)) return { is: "person" };
  return undefined;
}
function eachCell(cells: string[], f: (c: string, i: number, at: number) => void): void { let at = 0; cells.forEach((c, i) => { f(c, i, at); at += c.length + 3; }); }
function cellNames(cells: string[], columns: Column[], see: (from: number, to: number, staff: boolean) => void): void {
  eachCell(cells, (c, i, at) => { const k = columns[i]; if ((k?.is === "person" || k?.is === "staff") && c.trim() && !/@|\d/.test(c) && !tokens(c).some((t) => FIRM.has(t.f)) && !tokens(c).every((t) => COMMON.has(t.f) && !GIVEN.has(t.f)) && c.length < 60) see(at, at + c.length, !!k.staff); });
}
function cellSpans(cells: string[], names: string[], add: (from: number, to: number, is: Hidden, key: string, more?: Partial<Span>) => void, on?: string): void {
  eachCell(cells, (c, i, at) => {
    const k = names[i] === undefined ? undefined : columnIs(names[i]!);
    if (!k || !c.trim() || k.is === "person" || k.is === "staff" || (k.is === "email" && DESK.test(c)) || /^(n\/?a|none|no|yes|-|unknown)$/i.test(c.trim())) return;
    const y = k.is === "date of birth" ? yearOf(c) : undefined;
    add(at, at + c.length, k.is, c, k.is === "health" ? { note: "condition" } : y && on ? { note: `aged ${age(c, y, on)}` } : {});
  });
}

/** A last look at anything about to leave for a model: what can be told by its shape alone and was missed goes out unnumbered. */
export function bare(s: string): string {
  let out = s.replace(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu, (m) => (DESK.test(m) ? m : "[email]"));
  for (const x of SHAPED.slice(0, 4)) out = out.replace(x.re, (m) => (!x.ok || x.ok(m.replace(/\D/g, ""), m) ? `[${x.is}]` : m));
  return out;
}

/** One piece of text or one conversation by itself: what a run is put through before it becomes a test. */
export function hideTalk(lines: { words: string; who?: Who; label?: string }[], on?: string): { lines: { words: string; who?: Who; label?: string }[]; hidden: Hid["hidden"] } {
  const [f] = hide([{ lines, ...(on ? { on } : {}) }]);
  return { lines: f!.lines, hidden: f!.hidden };
}

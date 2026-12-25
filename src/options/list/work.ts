import { inGroup, list, num, one, pick, rows, some, span, text, time, usual, yes } from "../make.ts";

const m = inGroup("model"), w = inGroup("model", "work");
export const model = [
  m("id", "Model", "Which model reads, decides and writes. Stronger ones make fewer mistakes in long work, and cost more.", pick("models"), usual("claude-opus-5-6", "It is set when the agent is made"), 2, { mind: "Price and speed", plain: { label: "How strong a mind it has", about: "A stronger one makes fewer mistakes in long work, and costs more." } }),
  m("effort", "Effort", "How long it thinks before it answers.", one(["low", "Little"], ["medium", "Some"], ["high", "Much"], ["xhigh", "A great deal"], ["max", "As much as it can"]), usual("medium", "Right for looking up and writing", ["size > 12", "high", "It has many tools to choose from"]), 2, { mind: "More effort takes longer and costs more", plain: { label: "How long it thinks" } }),
  m("through", "Who answers the model calls", "The service the company pays for its model, and where what is said goes.", one(["anthropic", "Anthropic"], ["host", "The cloud it lives on"], ["bedrock", "Amazon Bedrock"], ["vertex", "Google Cloud"], ["foundry", "Microsoft Foundry"]), usual("anthropic", "It is set when the agent is made"), 2, { with: ["privacy.model-place"], plain: { label: "Who the company pays for its thinking" } }),
  w("small-model", "Model for small work", "A quicker, cheaper model for sorting, short notes and checks. The main one still answers people and decides on writes.", pick("models"), usual(null, "One model does all of it"), 3, { mind: "Costs less, and misses more" }),
  w("fallback", "When the model does not answer", "Another model that takes over, for that turn only, when the first is down or overloaded.", pick("models"), usual(null, "It says that it cannot answer now, and tries again"), 3, { mind: "Answers may differ a little while it is in use" }),
  w("patience", "How long people wait for the first word", "After this it says that it is still working.", span("5 minutes", "1 hour"), usual(null, "What it is doing is shown all along"), 3),
  w("turns", "Steps in one go", "How many times it may look something up or act before it has to stop and say where it is.", num(5, 200), usual(40, "Long enough for real work, short enough that it cannot go round for ever"), 3, { mind: "Each step costs money" }),
  w("cache", "Keeping its instructions ready", "How long the model keeps its instructions, so that they are not paid for in full each time.", one(["5m", "5 minutes"], ["1h", "1 hour"]), usual("5m", "People answer each other within minutes"), 3, { mind: "For an hour they cost twice the price of new text once, against a quarter more for five minutes; read back, they cost a tenth (platform.claude.com/docs/en/build-with-claude/prompt-caching)" }),
  w("long-talk", "Very long conversations", "What it does when a conversation is longer than it can keep in view.", one(["short", "Sums up the older part and goes on"], ["new", "Asks to begin a new one"]), usual("short", "People expect to go on"), 3),
  w("show-thinking", "Showing what it thought", "Whether people can open what it thought before it answered.", yes, usual(false, "It is long, and reads as if it were the answer"), 3, { when: "talks == true" }),
];

const s = inGroup("starts", "work"), each = inGroup("starts");
export const starts = [
  each("zone", "Time zone", "Whose clock its times are on, summer time included.", pick("zones"), usual("Europe/London", "The zone of the computer it was made on"), 2, { at: "starts[schedule|nothing].zone", when: "has contains \"schedule\" or has contains \"nothing\"" }),
  each("every", "How often it looks", "For work that starts when something is new or a figure passes a line, on a platform that does not say so itself.", span("1 minute", "7 days"), usual("15 minutes", "Soon enough for work done by people"), 2, { at: "starts[condition].every", when: "has contains \"condition\"", mind: "Each look is a call, and platforms allow only so many" }),
  s("holidays", "Public holidays", "Whose holidays it keeps. On those days nothing starts by the clock.", text("England and Wales"), usual(null, "It works every day it is told to"), 2, { when: "alone == true" }),
  s("on-holiday", "Work that falls on a holiday", "Whether it is left out or done on the next working day.", one(["next", "The next working day"], ["before", "The working day before"], ["skip", "Left out"]), usual("next", "Late is better than not at all"), 3, { when: "alone == true", with: ["starts.holidays"] }),
  s("quiet", "Quiet hours", "Between these times it sends nothing to people by itself. What it would have sent waits, is looked at again, and goes out when they end. What somebody asks for in a conversation goes at once, and so does handing over to a person.", rows({ from: ["From", time], to: ["To", time], days: ["Days", some(["weekdays", "Monday to Friday"], ["weekend", "Saturday and Sunday"], ["all", "Every day"])] }), usual([], "It writes whenever its work is done", ["does contains \"send\" and outside == true and alone == true", [{ from: "20:00", to: "08:00", days: ["all"] }], "Nobody wants a message from a company at night"]), 1, { ask: "Are there hours when it should not write to people?", when: "does contains \"send\"" }),
  s("missed", "When a start was missed", "What it does when it was down at the time.", one(["once", "Runs once when it is back"], ["skip", "Waits for the next time"], ["ask", "Asks somebody"]), usual("once", "The work was wanted", ["does contains \"send\" and outside == true", "ask", "A reminder that comes late may be wrong by then"]), 3, { when: "alone == true" }),
  s("overlap", "When it is still busy with the last run", "Whether a new start waits, or is left out.", one(["wait", "It waits"], ["skip", "It is left out"]), usual("wait", "Nothing is lost"), 3, { when: "alone == true" }),
  s("nothing-new", "When there was nothing to do", "Whether it says so.", one(["silent", "It says nothing"], ["say", "It says that there was nothing"]), usual("silent", "A message that says nothing is not read twice"), 2, { when: "alone == true", tell: { silent: "Where work that started by itself found nothing to do, send no message about it.", say: "Where work that started by itself found nothing to do, say so in one line." } }),
  s("batch", "Many at once", "How many it takes in one run. The rest wait for the next.", num(1, 1000), usual(50, "One wrong idea cannot then spoil hundreds of records"), 2, { when: "alone == true" }),
  s("spread", "Spreading them out", "Leaves a little time between one message and the next.", yes, usual(false, "Few go out at a time", ["outside == true and does contains \"send\"", true, "Mail services take a sudden burst for junk"]), 3, { when: "alone == true and does contains \"send\"" }),
  s("group-events", "Several things at once", "Waits a moment, so that ten changes to one record start it once and not ten times.", span("1 minute", "1 hour"), usual(null, "Each one starts it"), 3, { when: "has contains \"event\" or has contains \"webhook\"" }),
];

const a = inGroup("actions", "calls"), t = inGroup("actions");
export const actions = [
  t("ask", "Asking first, for one action", "Overrides what the rules say for this action alone: never, always, or from an amount.", one(["never", "Goes ahead"], ["always", "Asks each time"]), usual(null, "As its rules say"), 2, { at: "tools[*].ask" }),
  a("look-first", "Looking before it writes", "It reads a record again just before it changes it, and stops when somebody else has changed it since.", yes, usual(true, "Otherwise it may undo a colleague's work"), 3, { when: "does contains \"change\"" }),
  a("twice", "Doing a thing twice", "Before it makes a record, it looks whether the same one is there already.", one(["stop", "Stops and says so"], ["use", "Uses the one that is there"], ["make", "Makes it anyway"]), usual("stop", "Two invoices for one job are hard to put right"), 2, { when: "does contains \"create\"", tell: { stop: "Before you create a record, look whether the same one is there already. If it is, say so and create nothing.", use: "Before you create a record, look whether the same one is there already. If it is, use that one.", make: "" } }),
  a("draft", "Drafts", "Where a platform keeps drafts, it leaves the draft for somebody to send or post.", yes, usual(false, "It asks first in any case"), 2, { when: "does contains \"send\" or does contains \"create\"", tell: { yes: "Where the platform keeps drafts, leave a draft and say where it is. Do not send or post it.", no: "" } }),
  a("undo", "Taking back", "Says after a change how it can be taken back, where it can.", yes, usual(true, "People act sooner when they can go back"), 3, { when: "does contains \"change\" or does contains \"create\"", tell: { yes: "After a change that can be taken back, say in a few words how.", no: "" } }),
  a("note", "A note on the record", "Leaves a line on each record it changes, saying who asked and why.", yes, usual(false, "Not every platform has a place for it"), 2, { when: "does contains \"change\"", tell: { yes: "Where the platform has notes, leave one on each record you change: what you changed, for whom and why.", no: "" } }),
  a("attach", "Files on records", "Where it keeps a file that came with a request.", one(["record", "On the record it belongs to"], ["leave", "Where it came from"]), usual("record", "Whoever opens the record later finds it"), 3, { when: "abilities.read is not empty" }),
  a("empty", "Missing details", "What it does when a record needs something nobody gave.", one(["ask", "Asks for it"], ["leave", "Leaves it empty and says so"]), usual("ask", "A guess in a record is taken for a fact", ["talks == false", "leave", "There is nobody to ask"]), 2, { tell: { ask: "When a record needs something you were not given, ask for it. Never make it up.", leave: "When a record needs something you were not given, leave it empty where that is allowed and say so. Never make it up." } }),
];

const c = inGroup("calls");
export const calls = [
  c("timeout", "Waiting for a platform", "How long it waits for one answer.", num(5, 300, "seconds"), usual(30, "Most answer within a second"), 3),
  c("tries", "Trying again", "How often it asks again when a platform does not answer. A write is asked again only where the platform can tell that it is the same one.", num(0, 10), usual(3, "Short faults pass"), 3),
  c("wait", "Waiting between tries", "The first wait. Each next one is twice as long, a little uneven, so that many do not come back at the same moment.", num(1, 60, "seconds"), usual(1, "Enough for a short fault"), 3),
  c("busy", "When a platform says it is too busy", "Whether it waits as long as the platform asks, or gives up after a while.", span("1 minute", "1 hour"), usual("5 minutes", "Somebody is waiting for it"), 3),
  c("at-once", "Calls at the same time", "How many it makes side by side to one platform.", num(1, 50), usual(4, "Quick, and inside what most platforms allow"), 3),
  c("share", "Share of the platform's allowance", "The part of what the platform allows in a day that this agent may use up, so that other systems are not left without.", num(1, 100, "%"), usual(50, "Other systems use the same allowance"), 3),
  c("pages", "Reading long lists", "How many pages of a list it reads before it stops and says so.", num(1, 1000), usual(20, "Some lists have no end"), 3),
  c("size", "Size of an answer", "How much of one answer it takes in. More is cut, and it says that it was.", num(5, 500, "thousand characters"), usual(60, "Enough for a page of records", ["size > 20", 40, "It has many tools and needs the room"]), 3, { mind: "All it reads is paid for" }),
  c("remember", "Using an answer again", "How long it may use what it has read before it reads it again.", span("1 minute", "1 day"), usual(null, "It reads again each time"), 3, { mind: "It may then speak of something that has changed" }),
  c("down", "When a platform is down", "What it does with work that needs it.", one(["wait", "Keeps it and does it when the platform is back"], ["say", "Says so and stops"]), usual("say", "People can then do it another way", ["alone == true and talks == false", "wait", "Nobody is there to do it another way"]), 2, { tell: { say: "When a platform does not answer, say which one and what could not be done.", wait: "When a platform does not answer, say which one, and that the work waits until it is back." } }),
  c("agent-name", "How it names itself to platforms", "The name in their records of who called, so that an administrator can tell it from others.", text("harrow-chaser", 60), usual(null, "The agent's own name"), 3),
];

const f = inGroup("flow", "work");
export const flow = [
  f("goes-on", "After a stop", "Whether long work goes on where it was, after a restart or a new version.", one(["on", "Where it was"], ["again", "From the start"]), usual("on", "What was done is not done twice"), 3, { when: "flows is not empty" }),
  f("stuck-for", "Work that stands still", "After how long somebody is told that nothing has moved.", span("1 hour", "60 days"), usual("3 days", "Long enough for an answer, short enough to matter"), 2, { when: "flows is not empty" }),
  f("tell-progress", "Saying how it goes", "How often whoever asked hears about long work.", one(["ends", "When it is done"], ["steps", "At each step"], ["day", "Once a day"]), usual("ends", "Nobody has asked for more"), 2, { when: "flows is not empty" }),
  f("may-stop", "Who may stop it", "Who may end work that is under way.", one(["asker", "Whoever asked for it"], ["approver", "Also those who say yes to it"], ["all", "Everybody who uses it"]), usual("approver", "They answer for it"), 3, { when: "flows is not empty" }),
];

const g = inGroup("team");
export const team = [
  g("how", "How they work together", "One leads and hands out parts, or the conversation moves from one to the next, or all work at the same time.", one(["lead", "One leads"], ["pass", "The conversation moves"], ["side", "All at once"]), usual("lead", "One answers for the result"), 2, { when: "team is not empty" }),
  inGroup("team", "work")("team-deep", "Handing work on", "How many times a piece of work may be handed from one agent to the next.", num(1, 5), usual(2, "Further than that nobody can follow it"), 3, { when: "team is not empty" }),
  inGroup("team", "work")("team-shows", "Who people see", "Whether they see which agent did what.", one(["one", "One name"], ["each", "Each by its own name"]), usual("one", "People care about the answer"), 3, { when: "team is not empty" }),
];

const b = inGroup("abilities");
export const abilities = [
  b("read", "Files it can read", "What people may send it, and what it may open in a platform.", some(["documents", "Documents"], ["scans", "Scans and photographs of paper"], ["pictures", "Pictures"], ["audio", "Recordings"], ["video", "Video"]), usual(null, "What its job needs"), 1, { ask: "Will it be sent files?" }),
  b("search", "Looking things up on the web", "Whether it may search the web.", yes, usual(false, "Its work is in your own systems"), 2, { at: "abilities.web.search", mind: "Each search costs money, and what it finds was written by strangers" }),
  b("pages", "Opening web pages", "Whether it may open a page it was given or has found.", yes, usual(false, "Its work is in your own systems"), 2, { at: "abilities.web.pages" }),
  b("only-sites", "Only these sites", "It opens nothing else.", list(text("example.com")), usual([], "Any site"), 2, { at: "abilities.web.only", when: "abilities.web is not empty" }),
  b("never-sites", "Never these sites", "It does not open them, whoever asks.", list(text("example.com")), usual([], "None are shut out"), 3, { at: "abilities.web.never", when: "abilities.web is not empty" }),
  b("web-most", "Searches in one go", "How many searches and pages it may use for one answer.", num(1, 50), usual(5, "Enough to check a fact against a second page"), 3, { at: "abilities.web.most", when: "abilities.web is not empty", mind: "Each one costs money and time" }),
  b("code", "Sums and data in code", "Works out totals and compares lists by running code in a sealed place, not in its head.", yes, usual(false, "Its sums are done by its tools"), 2),
  b("make", "Files it can make", "What it may hand back besides text.", some(["document", "Word document"], ["pdf", "PDF"], ["sheet", "Spreadsheet"], ["slides", "Slides"], ["picture", "Picture"]), usual(null, "What its job needs"), 2),
  inGroup("abilities", "work")("file-size", "Largest file", "Larger ones are turned away with a word about why.", num(1, 200, "MB"), usual(20, "A long scan is about that"), 3, { when: "abilities.read is not empty" }),
  inGroup("abilities", "work")("file-pages", "Longest document", "How many pages it reads. It says so when there are more.", num(1, 1000, "pages"), usual(100, "Longer ones belong in its documents, where they can be searched"), 3, { when: "abilities.read is not empty", mind: "Every page read is paid for" }),
  inGroup("abilities", "work")("letterhead", "Paper it writes on", "A template for the documents it makes.", { is: "file", types: [".docx", ".xlsx", ".pptx"] }, usual(null, "Plain pages"), 2, { when: "abilities.make is not empty" }),
  inGroup("abilities", "work")("screen-watch", "Working a screen", "Whether somebody has to look on while it works a screen in a browser.", yes, usual(true, "A page can change overnight"), 2, { when: "abilities.screens is not empty" }),
];

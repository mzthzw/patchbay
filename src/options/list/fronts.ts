import { inGroup, list, long, num, one, pick, some, span, text, usual, yes } from "../make.ts";
import type { Kind, Option, Usual } from "../types.ts";

type More = Omit<Partial<Option>, "id" | "group" | "label" | "about" | "value" | "usual" | "depth">;
/** Under the options of these front ends, and shown when it has one of them. */
const on = (ids: string, group: "front" | "voice" = "front") => (id: string, label: string, about: string, value: Kind, was: Usual, depth: 1 | 2 | 3, more: More = {}): Option => {
  const own = ids.split("|").map((i) => `has contains "${i}"`).join(" or ");
  return inGroup(group)(id, label, about, value, was, depth, { ...more, at: `fronts[${ids}].options.${id.replace(/^(slack|teams|email|sms|whatsapp|widget|web|api|mcp|discord|telegram|google-chat|webex|zoom|a2a|cli)-/, "").replace(/-(\w)/g, (_, c: string) => c.toUpperCase())}`, when: more.when ? `(${own}) and (${more.when})` : own });
};

const chat = on("slack|teams|google-chat|webex|zoom|discord"), any = on("slack|teams|google-chat|webex|zoom|discord|telegram|whatsapp");
const slack = on("slack"), teams = on("teams"), page = on("web|widget"), widget = on("widget"), web = on("web"), mail = on("email"), sms = on("sms"), wa = on("whatsapp"), api = on("api|mcp|a2a");
const SLACK = "https://docs.slack.dev/reference/methods/chat.postMessage", TEAMS = "https://learn.microsoft.com/en-us/microsoftteams/platform/bots/streaming-ux";
export const fronts = [
  chat("where", "Where it answers", "In a conversation of its own, in channels, or in both.", one(["both", "Both"], ["direct", "Only in a conversation of its own"], ["channels", "Only in channels"]), usual("both", "People ask where they already are", ["does contains \"money\"", "direct", "Others in a channel would see the amounts"]), 1, { ask: "Should it answer in channels too, or only one to one?" }),
  chat("channels", "Which channels", "It answers in these and leaves the others alone.", pick("channels", true), usual(null, "Every channel somebody adds it to"), 2),
  chat("hears", "What it listens to in a channel", "Only messages that name it, or all of them.", one(["named", "Only messages that name it"], ["thread", "Also what follows in a thread it is in"], ["all", "Every message"]), usual("thread", "Nobody wants to name it in each reply"), 2, { mind: "Listening to everything means that it reads what people did not write to it", not: [{ where: "teams", why: "Without a further permission in the app it gets only messages that name it, so \"every message\" and replies that do not name it need that permission", page: "https://learn.microsoft.com/en-us/microsoftteams/platform/bots/how-to/conversations/channel-messages-with-rsc" }] }),
  chat("threads", "Answers in threads", "Under the message it answers, or as a new message in the channel.", one(["thread", "Under the message"], ["channel", "In the channel"]), usual("thread", "The channel stays readable"), 2),
  chat("private", "Answers only the asker sees", "In a channel, whether amounts and personal details go to the person alone.", yes, usual(false, "The channel is where they asked", ["does contains \"money\"", true, "A channel has more readers than whoever asked"]), 2),
  chat("cards", "Cards", "Whether it shows records and questions as cards with buttons, or as plain text.", one(["cards", "Cards"], ["text", "Plain text"]), usual("cards", "Yes and No are then one press"), 3),
  chat("working", "Showing that it works", "How people see that it has read their message.", one(["status", "A line that says what it is doing"], ["reaction", "A mark on their message"], ["none", "Nothing"]), usual("status", "People do not ask twice"), 3),
  chat("stream", "Answers as they are written", "Whether the text appears word by word.", yes, usual(true, "A long answer can be read from the start"), 3, { not: [{ where: "teams", why: "It ends after ten minutes, and cannot be used for messages nobody asked for", page: TEAMS }] }),
  chat("thumbs", "Asking whether an answer helped", "Adds two buttons under its answers. What people press goes into its record.", yes, usual(true, "It is the quickest way to find what it gets wrong"), 2),
  chat("reaction-starts", "Starting from a mark", "Somebody marks a message with this emoji and it takes that message up.", text(":inbox_tray:", 40), usual(null, "It is not used"), 3),
  chat("welcome", "When it joins a channel", "Whether it says in a line what it can do.", yes, usual(true, "People otherwise do not know it is there"), 3),
  chat("unfurl", "Previews of links", "Whether a link it sends opens into a picture and a text.", yes, usual(false, "Three previews hide the answer"), 3),
  slack("slack-home", "Home page in Slack", "What people see when they open it in the side bar.", one(["none", "Nothing"], ["help", "What it can do"], ["mine", "What it has open for them"]), usual("help", "It costs nothing and answers the first question"), 3),
  slack("slack-broadcast", "Also in the channel", "When it answers in a thread, whether the answer also stands in the channel.", yes, usual(false, "Whoever asked is in the thread", ["alone == true", false, "What it reports goes to the channel anyway"]), 3),
  slack("slack-connect", "Channels shared with other companies", "Whether it answers there.", yes, usual(false, "People from outside read along", ["outside == true", true, "It is made for them"]), 2),
  slack("slack-command", "Command", "A word people type after a slash to start it from anywhere.", text("/late", 32), usual(null, "It is not used"), 3),
  slack("slack-status-words", "What the status says", "Short lines shown while it works.", list(text("Looking in Xero", 50)), usual([], "What it is doing at that moment"), 3),
  teams("teams-label", "The label \"AI generated\"", "Whether Teams marks its messages.", yes, usual(true, "People see at once who wrote it"), 2, { mind: "On a text that appears word by word the label comes when it is finished" }),
  teams("teams-sensitivity", "Sensitivity label", "The company's label put on its messages.", text("Confidential", 80), usual(null, "None"), 3),
  teams("teams-cites", "Sources as numbers", "Whether sources stand as small numbers people can open.", yes, usual(true, "The text stays short"), 3, { when: "knowledge is not empty" }),
  teams("teams-tabs", "A page in Teams", "Whether it comes with a page that shows what it has open.", yes, usual(false, "The conversation is enough"), 3),
  any("long", "Answers longer than a message", "What it does when an answer does not fit.", one(["split", "Sends several"], ["file", "Sends a file"], ["short", "Shortens it and offers the rest"]), usual("short", "Nobody reads four messages in a row"), 3, { not: [
    { where: "slack", why: "A message is best under 4,000 characters and is cut at 40,000", page: SLACK },
    { where: "discord", why: "A message holds 2,000 characters", page: "https://docs.discord.com/developers/resources/message" },
    { where: "telegram", why: "A message holds 4,096 characters", page: "https://core.telegram.org/bots/api#sendmessage" },
    { where: "teams", why: "A message holds about 100 KB, and Microsoft advises 80", page: "https://learn.microsoft.com/en-us/microsoftteams/platform/bots/how-to/format-your-bot-messages" },
    { where: "google-chat", why: "A message holds 32,000 bytes, cards included", page: "https://developers.google.com/workspace/chat/create-messages" }] }),
  on("telegram|discord")("group-chats", "Groups", "Whether it can be added to a group.", yes, usual(false, "In a group everybody sees everybody's answers"), 2),
  on("google-chat")("google-chat-slow", "Work that takes longer", "What people see when an answer takes more than half a minute.", one(["note", "A line at once, the answer later"], ["wait", "Nothing until it is done"]), usual("note", "Google Chat takes an answer to a message for 30 seconds; after that it comes as a new one"), 3, { not: [{ where: "google-chat", why: "An answer later than 30 seconds has to be sent as a message of its own", page: "https://developers.google.com/workspace/chat/receive-respond-interactions" }] }),

  wa("whatsapp-buttons", "Buttons", "Whether it offers up to three answers to press.", yes, usual(true, "Typing on a telephone is slow"), 3, { not: [{ where: "whatsapp", why: "Three at most, with 20 characters each", page: "https://developers.facebook.com/docs/whatsapp/cloud-api/messages/interactive-reply-buttons-messages" }] }),
  wa("whatsapp-later", "Writing after a day", "What it does when it has to write to somebody more than 24 hours after their last message.", one(["template", "Uses a message Meta has approved"], ["other", "Writes another way"], ["not", "Does not write"]), usual("template", "WhatsApp lets nothing else through"), 2, { mind: "Such messages have to be approved by Meta first, and are paid for", not: [{ where: "whatsapp", why: "After 24 hours only approved messages are delivered", page: "https://developers.facebook.com/docs/whatsapp/cloud-api/guides/send-messages" }] }),
  wa("whatsapp-templates", "Approved messages", "The names of the messages Meta has approved, and what each is for.", { is: "map", key: "Name", of: text("A reminder the day before") }, usual({}, "None were given"), 2),
  wa("whatsapp-voice", "Voice messages", "Whether it listens to them.", yes, usual(true, "Many people send nothing else", ["abilities.read is empty", false, "It was not given the ability to read recordings"]), 3),
  sms("sms-parts", "Longest text message", "How many parts one message may have. Each part is paid for.", num(1, 10, "parts"), usual(2, "Two parts are about 300 letters"), 2, { not: [{ where: "sms", why: "A part holds 153 letters, or 67 with signs such as emoji; ten parts at most", page: "https://www.twilio.com/docs/glossary/what-sms-character-limit" }] }),
  sms("sms-plain", "Plain letters only", "Replaces curly quotes and dashes, which would more than double the price of a message.", yes, usual(true, "Nobody sees the difference"), 3),
  sms("sms-stop", "The word STOP", "Whether it writes under the first message how to end it.", yes, usual(true, "People must be able to refuse, and many carriers ask for it"), 2),
  sms("sms-sender", "Sender", "The number or name messages come from.", text("+44 1632 960123", 20), usual(null, "The number of the connected account"), 2),

  mail("email-address", "Address", "The mailbox it reads and answers from.", text("orders@example.com", 120), usual(null, "The mailbox of the connected account"), 1, { ask: "Which mailbox does it look after?" }),
  mail("email-from", "Sender's name", "The name people see in their inbox.", text("Harrow & Finch orders", 80), usual(null, "Its title"), 2),
  mail("email-reply-to", "Answers go to", "Another address for replies.", text("accounts@example.com", 120), usual(null, "The address it writes from"), 3),
  mail("email-copy", "Copies", "Who gets a copy of what it sends.", list(text("accounts@example.com")), usual([], "Nobody"), 2),
  mail("email-takes", "Which messages it takes up", "All that come in, or those it is sure are for it.", one(["all", "All"], ["sure", "Those it is sure about"], ["folder", "Those in one folder"]), usual("sure", "A mailbox gets much that is not for it"), 2),
  mail("email-folder", "Folder or label", "It takes up only what lies here.", text("For the assistant"), usual(null, "None was given"), 3, { with: ["front.email-takes"] }),
  mail("email-done", "When it has answered", "What it does with the message.", one(["leave", "Leaves it"], ["read", "Marks it as read"], ["label", "Puts a label on it"], ["archive", "Puts it in the archive"]), usual("label", "Colleagues see what is done"), 2),
  mail("email-quote", "The message below", "Whether the message it answers stands under its own.", yes, usual(true, "It is what people expect from a letter"), 3),
  mail("email-style", "Look", "Plain text, or with the company's colours and logo.", one(["plain", "Plain text"], ["styled", "With the company's look"]), usual("plain", "It reads as written by a person and lands in fewer junk folders"), 3),
  mail("email-auto", "Automatic replies", "What it does with an out-of-office note.", one(["drop", "Leaves it"], ["wait", "Writes again when they are back"]), usual("drop", "Two machines can answer each other for ever"), 3),
  mail("email-attach", "Files with a message", "Whether it opens them.", yes, usual(true, "An order or an invoice mostly is one"), 2, { when: "abilities.read is not empty" }),
  mail("email-stop", "A way to end messages", "Whether messages nobody asked for say how to end them.", yes, usual(false, "It only answers", ["outside == true and alone == true", true, "People must be able to refuse"]), 2),

  web("web-sign-in", "Signing in to its page", "Who can open the page.", one(["company", "Colleagues, with their company sign-in"], ["link", "Anybody with the link"], ["all", "Everybody"]), usual("company", "It can look into the company's systems", ["outside == true", "all", "It is made for people outside"]), 1, { ask: "Who can open its page?" }),
  page("logo", "Logo", "Shown at the top.", { is: "file", types: [".svg", ".png"] }, usual(null, "Its name in letters"), 2),
  page("colour", "Colour", "For buttons and links.", { is: "colour" }, usual("#1a1a1a", "It goes with every logo"), 2),
  page("corners", "Corners", "Round or square.", one(["round", "Round"], ["soft", "A little round"], ["square", "Square"]), usual("soft", "It goes with most sites"), 3),
  page("theme", "Light or dark", "Which it uses.", one(["same", "As the person's device"], ["light", "Light"], ["dark", "Dark"]), usual("same", "They chose it"), 3),
  page("font", "Letters", "The typeface.", text("Inter, sans-serif"), usual(null, "The one of the page around it"), 3),
  widget("widget-side", "Where on the page", "The corner its button stands in.", one(["right", "Bottom right"], ["left", "Bottom left"], ["inside", "In a place on the page"]), usual("right", "People look for it there"), 2),
  widget("widget-sites", "Sites it may stand on", "Others cannot load it.", list(text("https://www.example.com")), usual([], "None yet: it stays shut until one is given"), 1, { ask: "Which site will it stand on?" }),
  widget("widget-opens", "Opening by itself", "Whether it opens without being pressed, and when.", one(["never", "Never"], ["time", "After a while on the page"], ["leaving", "When somebody is about to leave"]), usual("never", "People close what jumps at them"), 3),
  widget("widget-pages", "Which pages", "Parts of the site it is on.", list(text("/help/*")), usual([], "All of them"), 3),
  widget("widget-knows-page", "Knowing the page", "Whether it is told which page somebody is on.", yes, usual(true, "\"Is this in stock?\" then makes sense"), 3),
  widget("widget-away", "Outside opening hours", "What it does when no person is there to take over.", one(["same", "Works as always"], ["say", "Says when somebody is back"], ["hide", "Is not shown"]), usual("say", "It can still help, and nobody waits in vain"), 3),
  page("files", "Sending files", "Whether people can add a file.", yes, usual(false, "It cannot read files", ["abilities.read is not empty", true, "It can read them"]), 2),
  page("speak", "Speaking instead of typing", "Whether there is a button for it.", yes, usual(false, "Few use it at a desk"), 3),
  page("keep", "Going on later", "Whether somebody finds their conversation when they come back.", span("1 hour", "1 year"), usual("30 days", "Long enough for a matter that is still open", ["outside == true", "1 day", "Others may use the same computer"]), 3),
  page("notice", "Small print", "A line under the field where people type.", text("Do not send card numbers here.", 160), usual(null, "None"), 2),
  page("copy", "Taking the conversation with them", "Whether people can have it sent or save it.", yes, usual(true, "They may need it later"), 3),

  api("api-keys", "Who may call it", "How another system shows who it is.", one(["oauth", "By signing in for a person"], ["key", "With a key of its own"]), usual("oauth", "Each person then keeps their own rights"), 2),
  api("api-rate", "Calls in a minute", "How many one caller may make.", num(1, 6000), usual(60, "One each second"), 3),
  api("api-tell", "Long work", "The caller waits, or is told when it is done.", one(["wait", "It waits"], ["later", "It is told"]), usual("later", "Most callers give up after a minute"), 3),
  on("mcp|a2a")("mcp-shows", "What others can use", "The agent as a whole, or its single actions.", one(["whole", "The agent as a whole"], ["tools", "Its actions"], ["both", "Both"]), usual("whole", "Its rules then hold for whoever calls it"), 3),
  on("cli")("cli-output", "What it prints", "For people, or for other programs.", one(["text", "Text"], ["json", "Data"]), usual("text", "Somebody reads it"), 3),
];

const v = on("voice", "voice"), RELAY = "https://www.twilio.com/docs/voice/conversationrelay/conversationrelay-noun";
export const voice = [
  v("voice", "Voice", "The voice people hear.", pick("voices"), usual(null, "The first the voice service has for the language"), 1, { ask: "Which voice should it have?" }),
  v("speed", "How fast it speaks", "A little slower helps people who write along.", num(70, 130, "%"), usual(100, "As people usually speak"), 2),
  v("record", "Recording calls", "Whether calls are kept as sound.", one(["no", "No"], ["ask", "When the caller agrees"], ["yes", "Yes, and it says so"]), usual("no", "The written record is enough"), 1, { ask: "Should calls be recorded?", mind: "In many places the caller has to be told, or to agree" }),
  v("interrupt", "Being interrupted", "What stops it while it speaks.", one(["any", "Speaking or a key"], ["speech", "Speaking"], ["dtmf", "A key"], ["none", "Nothing"]), usual("any", "People do not wait for the end of a sentence"), 2),
  v("interrupt-ease", "How easily it stops", "A cough or a car should not stop it.", one(["high", "At the least sound"], ["medium", "At a word"], ["low", "Only when somebody goes on speaking"]), usual("medium", "It suits a call from a street"), 3),
  v("silence", "End of a sentence", "How long somebody has to be quiet before it answers.", num(600, 5000, "milliseconds"), usual(null, "The voice service decides by what was said"), 3, { not: [{ where: "voice", why: "Twilio takes from 600 to 5,000", page: RELAY }] }),
  v("quiet-caller", "When the caller says nothing", "After how many seconds it asks whether they are still there.", num(3, 60, "seconds"), usual(8, "Somebody may be looking for a number"), 2),
  v("quiet-end", "Ending a silent call", "How many times it asks before it hangs up.", num(1, 5), usual(2, "A line nobody is on costs money"), 3),
  v("keys", "Keys", "Whether callers can type on their telephone, for numbers and choices.", yes, usual(true, "A long number is typed more surely than it is said"), 2),
  v("spell", "Names and numbers", "Whether it reads back what it heard before it uses it.", yes, usual(true, "Fifteen and fifty sound the same"), 1, { ask: "Should it read names and numbers back to the caller?", tell: { yes: "On a call, read back names, numbers, dates and amounts before you use them.", no: "" } }),
  v("backchannel", "\"Mhm\" and \"yes\"", "Whether it goes on speaking when somebody only shows that they are listening.", yes, usual(true, "They are not trying to say something"), 3),
  v("words", "Words it should know", "Names and products it would otherwise mishear.", list(text("Harrowmere")), usual([], "None were given"), 2),
  v("say-as", "How words are said", "For names it says wrongly.", { is: "map", key: "Word", of: text("SHIV-awn") }, usual({}, "None were given"), 3),
  v("machine", "When an answering machine picks up", "For calls it makes.", one(["leave", "Leaves a short message"], ["end", "Hangs up"], ["again", "Hangs up and tries later"]), usual("leave", "They then know who called"), 2, { when: "does contains \"send\"" }),
  v("machine-says", "The message it leaves", "It names no private detail: others may hear it.", long("This is Harrow & Finch about your delivery. Please call us on 01632 960123."), usual(null, "Who called and a number to call back"), 3, { when: "does contains \"send\"" }),
  v("transfer", "Putting somebody through", "The number a caller is put through to.", text("+44 1632 960123", 20), usual(null, "It takes a message"), 1, { ask: "Which number should it put callers through to?" }),
  v("transfer-says", "Before it puts them through", "Whether it tells the colleague first what the call is about.", one(["tell", "Tells them first"], ["straight", "Puts them straight through"]), usual("tell", "The caller does not have to say it all again"), 2),
  v("busy", "When nobody picks up", "What the caller hears after it tried to put them through.", one(["message", "It takes a message"], ["back", "It offers a call back"], ["wait", "They wait"]), usual("message", "Waiting is what people complain about"), 2),
  v("longest", "Longest call", "Then it says that it has to end, and how to go on.", num(1, 120, "minutes"), usual(15, "Most are over in five"), 3),
  v("hours", "When it picks up", "Always, or only at certain times.", one(["always", "Always"], ["closed", "Only when nobody is in"], ["open", "Only in opening hours"]), usual("always", "It has no evenings"), 1, { ask: "When should it pick up?" }),
  v("noise", "Sound while it looks something up", "What the caller hears.", one(["words", "A few words"], ["typing", "Quiet typing"], ["none", "Nothing"]), usual("words", "Silence sounds like a dropped line"), 3),
  v("known", "Knowing who calls", "Whether it looks up the number. A number alone never proves who somebody is.", yes, usual(true, "It can then ask fewer questions"), 2),
  v("after", "After the call", "What it sends the caller.", some(["text", "A text message with what was agreed"], ["email", "An email with what was agreed"]), usual([], "Nothing"), 2),
];

// Written by src/options/write.ts from the list of settings. Do not change it here.

export interface AnswersSettings {
  /** What it calls itself. */
  name?: string;
  /** Saying it is not a person. Usual: asked. */
  sayMachine?: "first" | "asked" | "every";
  /** How long its answers are. Usual: short. */
  length?: "line" | "short" | "full";
  /** How it sounds. Usual: plain. */
  manner?: "plain" | "warm" | "formal" | "brisk";
  /** The company's own words. */
  ownWords?: ({ say: string; not: string })[];
  /** What it never says. */
  neverSay?: string[];
  /** An answer to copy. */
  example?: string;
  /** Languages it answers in. */
  languages?: string[];
  /** Language it starts in. Usual: English. */
  language?: string;
  /** Spelling. Usual: same. */
  spelling?: "uk" | "us" | "same";
  /** How easy it is to read. Usual: usual. */
  reading?: "easy" | "usual" | "expert";
  /** First words. */
  greeting?: string;
  /** Things to ask it. */
  starters?: string[];
  /** How sure it must be. Usual: seen. */
  sure?: "seen" | "likely";
  /** When it is not sure. Usual: ask. */
  unsure?: "ask" | "say" | "best" | "person";
  /** Showing where it got it. Usual: documents. */
  sources?: "always" | "asked" | "documents";
  /** Quoting documents. Usual: words. */
  quote?: "words" | "own";
  /** Old documents. Usual: 2 years. */
  old?: string;
  /** How figures are written. Usual: comma. */
  figures?: "comma" | "point" | "space";
  /** How dates are written. Usual: words. */
  dates?: "words" | "dmy" | "mdy" | "iso";
  /** Rounding. Usual: exact. */
  round?: "exact" | "whole" | "thousand";
  /** Long lists. Usual: 10. */
  many?: number;
  /** Tables. Usual: when. */
  tables?: "when" | "never";
  /** Emoji. Usual: none. */
  emoji?: "none" | "few" | "same";
  /** Links. Usual: true. */
  links?: boolean;
  /** What it offers next. Usual: useful. */
  offer?: "useful" | "never";
  /** Saying sorry. Usual: once. */
  sorry?: "once" | "facts";
  /** When somebody is angry or upset. Usual: calm. */
  upset?: "calm" | "person";
  /** Advice it does not give. */
  advice?: ("health" | "law" | "money" | "tax" | "people")[];
  /** Questions that are not its work. Usual: no. */
  offTopic?: "no" | "short";
  /** Speaking of other companies. Usual: facts. */
  rivals?: "none" | "facts";
  /** How a conversation ends. Usual: just. */
  close?: "just" | "ask";
  /** How messages are signed. */
  sign?: string;
  /** While it is working. Usual: steps. */
  busy?: "steps" | "dots";
  /** When the documents do not say. Usual: say. */
  notFound?: "say" | "general";
  /** When two documents differ. Usual: both. */
  differ?: "newer" | "both";
}

export interface PeopleSettings {
  /** Who it talks to. */
  from?: "inside" | "both";
  /** Who may use it. */
  who?: string[];
  /** Who may not. */
  notThem?: string[];
  /** Guests. Usual: no. */
  guests?: "no" | "yes" | "ask";
  /** Proving who they are. Usual: none. */
  signIn?: "none" | "code" | "facts" | "login";
  /** How long that holds. Usual: 1 hour. */
  proofLasts?: string;
  /** Wrong tries. Usual: 3. */
  proofTries?: number;
  /** What it does for somebody it does not know. Usual: general. */
  without?: "general" | "nothing";
  /** Asking for somebody else. Usual: rights. */
  forOthers?: "rights" | "never";
  /** What some groups do not see. */
  see?: ({ who: string; not: string[] })[];
  /** What only some groups may ask for. */
  do?: ({ who: string; may: string[] })[];
  /** Children. In years. */
  age?: number;
  /** Who answers for it. */
  owner?: string;
  /** People who cannot see or hear well. Usual: true. */
  readAloud?: boolean;
}

export interface CallsSettings {
  /** When a sign-in has run out. Usual: ask. */
  signedOut?: "ask" | "owner";
  /** Before a sign-in runs out. Usual: 14 days. */
  signInWarn?: string;
  /** Looking before it writes. Usual: true. */
  lookFirst?: boolean;
  /** Doing a thing twice. Usual: stop. */
  twice?: "stop" | "use" | "make";
  /** Drafts. Usual: false. */
  draft?: boolean;
  /** Taking back. Usual: true. */
  undo?: boolean;
  /** A note on the record. Usual: false. */
  note?: boolean;
  /** Files on records. Usual: record. */
  attach?: "record" | "leave";
  /** Missing details. Usual: ask. */
  empty?: "ask" | "leave";
  /** Waiting for a platform. In seconds. Usual: 30. */
  timeout?: number;
  /** Trying again. Usual: 3. */
  tries?: number;
  /** Waiting between tries. In seconds. Usual: 1. */
  wait?: number;
  /** When a platform says it is too busy. Usual: 5 minutes. */
  busy?: string;
  /** Calls at the same time. Usual: 4. */
  atOnce?: number;
  /** Share of the platform's allowance. In per cent. Usual: 50. */
  share?: number;
  /** Reading long lists. Usual: 20. */
  pages?: number;
  /** Size of an answer. In thousand characters. Usual: 60. */
  size?: number;
  /** Using an answer again. */
  remember?: string;
  /** When a platform is down. Usual: say. */
  down?: "wait" | "say";
  /** How it names itself to platforms. */
  agentName?: string;
}

export interface ApprovalsSettings {
  /** Who says yes from which amount. */
  byAmount?: ({ over: number; currency: string; who: string })[];
  /** Your own request. Usual: yes. */
  notOwn?: "yes" | "no";
  /** Two people. */
  two?: { over: number; currency: string };
  /** Where they are asked. Usual: here. */
  where?: "here" | "direct" | "channel" | "email";
  /** Which channel. */
  channel?: string;
  /** Reminding them. Usual: 4 hours. */
  remind?: string;
  /** How often it reminds. Usual: 2. */
  reminders?: number;
  /** Who stands in. */
  standIn?: string;
  /** Finding out that somebody is away. Usual: false. */
  away?: boolean;
  /** How long a question stands. Usual: 7 days. */
  expires?: string;
  /** Nobody answers. Usual: stop. */
  nobody?: "stop" | "stand-in" | "owner";
  /** A reason for no. Usual: may. */
  reason?: "may" | "must";
  /** Changing it before saying yes. Usual: true. */
  change?: boolean;
  /** Many at once. Usual: true. */
  together?: boolean;
  /** What they see. Usual: both. */
  show?: "change" | "both";
  /** A yes for next time. Usual: false. */
  later?: boolean;
  /** Keeping who said yes. Usual: 7 years. */
  record?: string;
}

export interface LimitsSettings {
  /** For one person in a day. */
  personDay?: number;
  /** For one conversation. Usual: 200. */
  talk?: number;
  /** Changes in one run. Usual: 50. */
  writes?: number;
  /** Messages in one run. Usual: 50. */
  sends?: number;
  /** Messages to one person. */
  samePerson?: number;
  /** Changes to one record. Usual: 5. */
  recordDay?: number;
  /** Largest amount. */
  amount?: { most: number; currency: string };
  /** Longest run. Usual: 30 minutes. */
  time?: string;
  /** Before a limit. In per cent. Usual: 80. */
  warn?: number;
}

export interface WorkSettings {
  /** Public holidays. */
  holidays?: string;
  /** Work that falls on a holiday. Usual: next. */
  onHoliday?: "next" | "before" | "skip";
  /** Quiet hours. */
  quiet?: ({ from: string; to: string; days: ("weekdays" | "weekend" | "all")[] })[];
  /** When a start was missed. Usual: once. */
  missed?: "once" | "skip" | "ask";
  /** When it is still busy with the last run. Usual: wait. */
  overlap?: "wait" | "skip";
  /** When there was nothing to do. Usual: silent. */
  nothingNew?: "silent" | "say";
  /** Many at once. Usual: 50. */
  batch?: number;
  /** Spreading them out. Usual: false. */
  spread?: boolean;
  /** Several things at once. */
  groupEvents?: string;
  /** Largest file. In MB. Usual: 20. */
  fileSize?: number;
  /** Longest document. In pages. Usual: 100. */
  filePages?: number;
  /** Paper it writes on. */
  letterhead?: string;
  /** Working a screen. Usual: true. */
  screenWatch?: boolean;
  /** After a stop. Usual: on. */
  goesOn?: "on" | "again";
  /** Work that stands still. Usual: 3 days. */
  stuckFor?: string;
  /** Saying how it goes. Usual: ends. */
  tellProgress?: "ends" | "steps" | "day";
  /** Who may stop it. Usual: approver. */
  mayStop?: "asker" | "approver" | "all";
  /** Handing work on. Usual: 2. */
  teamDeep?: number;
  /** Who people see. Usual: one. */
  teamShows?: "one" | "each";
  /** Model for small work. */
  smallModel?: string;
  /** When the model does not answer. */
  fallback?: string;
  /** How long people wait for the first word. */
  patience?: string;
  /** Steps in one go. Usual: 40. */
  turns?: number;
  /** Keeping its instructions ready. Usual: 5m. */
  cache?: "5m" | "1h";
  /** Very long conversations. Usual: short. */
  longTalk?: "short" | "new";
  /** Showing what it thought. Usual: false. */
  showThinking?: boolean;
}

export interface PrivacySettings {
  /** Seeing what it knows. Usual: true. */
  mayAsk?: boolean;
  /** Forgetting on request. Usual: now. */
  forget?: "now" | "owner";
  /** What it never keeps. */
  neverKeep?: ("health" | "money" | "faith" | "home" | "id")[];
  /** Taken out before the model sees it. */
  hide?: ("cards" | "bank" | "id" | "health" | "birth" | "email" | "phone" | "address")[];
  /** Where the model reads it. Usual: any. */
  modelPlace?: "any" | "us" | "eu" | "host";
  /** How long conversations are kept. Usual: 90 days. */
  talks?: string;
  /** How long files are kept. Usual: 7 days. */
  files?: string;
  /** Who may read conversations. Usual: owner. */
  read?: "nobody" | "owner" | "groups";
  /** Which groups. */
  readGroups?: string[];
  /** Telling people what is kept. */
  notice?: string;
  /** Asking for one's own. Usual: true. */
  copy?: boolean;
  /** Being deleted. Usual: name. */
  delete?: "name" | "all";
  /** When somebody types a password. Usual: drop. */
  secretsIn?: "drop" | "stop";
  /** Things it does not ask about. */
  special?: ("health" | "faith" | "politics" | "origin" | "union" | "sex")[];
  /** Decisions about people. Usual: person. */
  decides?: "person" | "agent";
}

export interface RecordsSettings {
  /** How long its record is kept. Usual: 1 year. */
  keep?: string;
  /** How much it writes down. Usual: read. */
  detail?: "did" | "read" | "all";
  /** Where its record goes. Usual: own. */
  where?: "own" | "logs" | "otel" | "bucket";
  /** Address. */
  address?: string;
  /** Record that cannot be changed. Usual: false. */
  sealed?: boolean;
  /** A summary now and then. Usual: none. */
  summary?: "none" | "week" | "month";
  /** What it could not do. Usual: true. */
  notAble?: boolean;
  /** A number for each run. Usual: false. */
  runLink?: boolean;
}

export interface ReleaseSettings {
  /** Who gets a new version first. Usual: all. */
  first?: "all" | "group" | "share";
  /** Which group. */
  group?: string;
  /** How many. In per cent. Usual: 10. */
  share?: number;
  /** For how long. Usual: 2 days. */
  wait?: string;
  /** Going back by itself. Usual: true. */
  back?: boolean;
  /** Trying without acting. In days. Usual: 0. */
  dry?: number;
  /** When versions may change. Usual: any. */
  hours?: "any" | "quiet" | "office";
  /** Who says yes to a new version. */
  yesFrom?: string;
  /** Telling people. Usual: false. */
  tell?: boolean;
  /** When its model is replaced. Usual: stay. */
  modelChange?: "stay" | "test";
}

export interface TestingSettings {
  /** Tests before a new version. Usual: all. */
  before?: "all" | "must" | "none";
  /** How often each test runs. Usual: 3. */
  times?: number;
  /** How many must pass. In per cent. Usual: 100. */
  pass?: number;
  /** Attacks. Usual: true. */
  attacks?: boolean;
  /** Testing what is in use. Usual: week. */
  still?: "none" | "week" | "day";
  /** Reading a few answers. Usual: 0. */
  readBack?: number;
  /** Tests from what went wrong. Usual: true. */
  fromReal?: boolean;
}

/** Parts of agent.yaml that hold settings and nothing else. */
export interface Places {
  answers?: AnswersSettings;
  people?: PeopleSettings;
  calls?: CallsSettings;
  approvals?: ApprovalsSettings;
  limits?: LimitsSettings;
  work?: WorkSettings;
  privacy?: PrivacySettings;
  records?: RecordsSettings;
  release?: ReleaseSettings;
  testing?: TestingSettings;
}

/** Under `fronts[].options`, by front end. */
export interface FrontSettings {
  "slack": {
    /** Where it answers. Usual: both. */
    where?: "both" | "direct" | "channels";
    /** Which channels. */
    channels?: string[];
    /** What it listens to in a channel. Usual: thread. */
    hears?: "named" | "thread" | "all";
    /** Answers in threads. Usual: thread. */
    threads?: "thread" | "channel";
    /** Answers only the asker sees. Usual: false. */
    private?: boolean;
    /** Cards. Usual: cards. */
    cards?: "cards" | "text";
    /** Showing that it works. Usual: status. */
    working?: "status" | "reaction" | "none";
    /** Answers as they are written. Usual: true. */
    stream?: boolean;
    /** Asking whether an answer helped. Usual: true. */
    thumbs?: boolean;
    /** Starting from a mark. */
    reactionStarts?: string;
    /** When it joins a channel. Usual: true. */
    welcome?: boolean;
    /** Previews of links. Usual: false. */
    unfurl?: boolean;
    /** Home page in Slack. Usual: help. */
    home?: "none" | "help" | "mine";
    /** Also in the channel. Usual: false. */
    broadcast?: boolean;
    /** Channels shared with other companies. Usual: false. */
    connect?: boolean;
    /** Command. */
    command?: string;
    /** What the status says. */
    statusWords?: string[];
    /** Answers longer than a message. Usual: short. */
    long?: "split" | "file" | "short";
  };
  "teams": {
    /** Where it answers. Usual: both. */
    where?: "both" | "direct" | "channels";
    /** Which channels. */
    channels?: string[];
    /** What it listens to in a channel. Usual: thread. */
    hears?: "named" | "thread" | "all";
    /** Answers in threads. Usual: thread. */
    threads?: "thread" | "channel";
    /** Answers only the asker sees. Usual: false. */
    private?: boolean;
    /** Cards. Usual: cards. */
    cards?: "cards" | "text";
    /** Showing that it works. Usual: status. */
    working?: "status" | "reaction" | "none";
    /** Answers as they are written. Usual: true. */
    stream?: boolean;
    /** Asking whether an answer helped. Usual: true. */
    thumbs?: boolean;
    /** Starting from a mark. */
    reactionStarts?: string;
    /** When it joins a channel. Usual: true. */
    welcome?: boolean;
    /** Previews of links. Usual: false. */
    unfurl?: boolean;
    /** The label "AI generated". Usual: true. */
    label?: boolean;
    /** Sensitivity label. */
    sensitivity?: string;
    /** Sources as numbers. Usual: true. */
    cites?: boolean;
    /** A page in Teams. Usual: false. */
    tabs?: boolean;
    /** Answers longer than a message. Usual: short. */
    long?: "split" | "file" | "short";
  };
  "google-chat": {
    /** Where it answers. Usual: both. */
    where?: "both" | "direct" | "channels";
    /** Which channels. */
    channels?: string[];
    /** What it listens to in a channel. Usual: thread. */
    hears?: "named" | "thread" | "all";
    /** Answers in threads. Usual: thread. */
    threads?: "thread" | "channel";
    /** Answers only the asker sees. Usual: false. */
    private?: boolean;
    /** Cards. Usual: cards. */
    cards?: "cards" | "text";
    /** Showing that it works. Usual: status. */
    working?: "status" | "reaction" | "none";
    /** Answers as they are written. Usual: true. */
    stream?: boolean;
    /** Asking whether an answer helped. Usual: true. */
    thumbs?: boolean;
    /** Starting from a mark. */
    reactionStarts?: string;
    /** When it joins a channel. Usual: true. */
    welcome?: boolean;
    /** Previews of links. Usual: false. */
    unfurl?: boolean;
    /** Answers longer than a message. Usual: short. */
    long?: "split" | "file" | "short";
    /** Work that takes longer. Usual: note. */
    slow?: "note" | "wait";
  };
  "webex": {
    /** Where it answers. Usual: both. */
    where?: "both" | "direct" | "channels";
    /** Which channels. */
    channels?: string[];
    /** What it listens to in a channel. Usual: thread. */
    hears?: "named" | "thread" | "all";
    /** Answers in threads. Usual: thread. */
    threads?: "thread" | "channel";
    /** Answers only the asker sees. Usual: false. */
    private?: boolean;
    /** Cards. Usual: cards. */
    cards?: "cards" | "text";
    /** Showing that it works. Usual: status. */
    working?: "status" | "reaction" | "none";
    /** Answers as they are written. Usual: true. */
    stream?: boolean;
    /** Asking whether an answer helped. Usual: true. */
    thumbs?: boolean;
    /** Starting from a mark. */
    reactionStarts?: string;
    /** When it joins a channel. Usual: true. */
    welcome?: boolean;
    /** Previews of links. Usual: false. */
    unfurl?: boolean;
    /** Answers longer than a message. Usual: short. */
    long?: "split" | "file" | "short";
  };
  "zoom": {
    /** Where it answers. Usual: both. */
    where?: "both" | "direct" | "channels";
    /** Which channels. */
    channels?: string[];
    /** What it listens to in a channel. Usual: thread. */
    hears?: "named" | "thread" | "all";
    /** Answers in threads. Usual: thread. */
    threads?: "thread" | "channel";
    /** Answers only the asker sees. Usual: false. */
    private?: boolean;
    /** Cards. Usual: cards. */
    cards?: "cards" | "text";
    /** Showing that it works. Usual: status. */
    working?: "status" | "reaction" | "none";
    /** Answers as they are written. Usual: true. */
    stream?: boolean;
    /** Asking whether an answer helped. Usual: true. */
    thumbs?: boolean;
    /** Starting from a mark. */
    reactionStarts?: string;
    /** When it joins a channel. Usual: true. */
    welcome?: boolean;
    /** Previews of links. Usual: false. */
    unfurl?: boolean;
    /** Answers longer than a message. Usual: short. */
    long?: "split" | "file" | "short";
  };
  "discord": {
    /** Where it answers. Usual: both. */
    where?: "both" | "direct" | "channels";
    /** Which channels. */
    channels?: string[];
    /** What it listens to in a channel. Usual: thread. */
    hears?: "named" | "thread" | "all";
    /** Answers in threads. Usual: thread. */
    threads?: "thread" | "channel";
    /** Answers only the asker sees. Usual: false. */
    private?: boolean;
    /** Cards. Usual: cards. */
    cards?: "cards" | "text";
    /** Showing that it works. Usual: status. */
    working?: "status" | "reaction" | "none";
    /** Answers as they are written. Usual: true. */
    stream?: boolean;
    /** Asking whether an answer helped. Usual: true. */
    thumbs?: boolean;
    /** Starting from a mark. */
    reactionStarts?: string;
    /** When it joins a channel. Usual: true. */
    welcome?: boolean;
    /** Previews of links. Usual: false. */
    unfurl?: boolean;
    /** Answers longer than a message. Usual: short. */
    long?: "split" | "file" | "short";
    /** Groups. Usual: false. */
    groupChats?: boolean;
  };
  "telegram": {
    /** Answers longer than a message. Usual: short. */
    long?: "split" | "file" | "short";
    /** Groups. Usual: false. */
    groupChats?: boolean;
  };
  "whatsapp": {
    /** Answers longer than a message. Usual: short. */
    long?: "split" | "file" | "short";
    /** Buttons. Usual: true. */
    buttons?: boolean;
    /** Writing after a day. Usual: template. */
    later?: "template" | "other" | "not";
    /** Approved messages. */
    templates?: Record<string, string>;
    /** Voice messages. Usual: true. */
    voice?: boolean;
  };
  "sms": {
    /** Longest text message. In parts. Usual: 2. */
    parts?: number;
    /** Plain letters only. Usual: true. */
    plain?: boolean;
    /** The word STOP. Usual: true. */
    stop?: boolean;
    /** Sender. */
    sender?: string;
  };
  "email": {
    /** Address. */
    address?: string;
    /** Sender's name. */
    from?: string;
    /** Answers go to. */
    replyTo?: string;
    /** Copies. */
    copy?: string[];
    /** Which messages it takes up. Usual: sure. */
    takes?: "all" | "sure" | "folder";
    /** Folder or label. */
    folder?: string;
    /** When it has answered. Usual: label. */
    done?: "leave" | "read" | "label" | "archive";
    /** The message below. Usual: true. */
    quote?: boolean;
    /** Look. Usual: plain. */
    style?: "plain" | "styled";
    /** Automatic replies. Usual: drop. */
    auto?: "drop" | "wait";
    /** Files with a message. Usual: true. */
    attach?: boolean;
    /** A way to end messages. Usual: false. */
    stop?: boolean;
  };
  "web": {
    /** Signing in to its page. Usual: company. */
    signIn?: "company" | "link" | "all";
    /** Logo. */
    logo?: string;
    /** Colour. Usual: #1a1a1a. */
    colour?: string;
    /** Corners. Usual: soft. */
    corners?: "round" | "soft" | "square";
    /** Light or dark. Usual: same. */
    theme?: "same" | "light" | "dark";
    /** Letters. */
    font?: string;
    /** Sending files. Usual: false. */
    files?: boolean;
    /** Speaking instead of typing. Usual: false. */
    speak?: boolean;
    /** Going on later. Usual: 30 days. */
    keep?: string;
    /** Small print. */
    notice?: string;
    /** Taking the conversation with them. Usual: true. */
    copy?: boolean;
  };
  "widget": {
    /** Logo. */
    logo?: string;
    /** Colour. Usual: #1a1a1a. */
    colour?: string;
    /** Corners. Usual: soft. */
    corners?: "round" | "soft" | "square";
    /** Light or dark. Usual: same. */
    theme?: "same" | "light" | "dark";
    /** Letters. */
    font?: string;
    /** Where on the page. Usual: right. */
    side?: "right" | "left" | "inside";
    /** Sites it may stand on. */
    sites?: string[];
    /** Opening by itself. Usual: never. */
    opens?: "never" | "time" | "leaving";
    /** Which pages. */
    pages?: string[];
    /** Knowing the page. Usual: true. */
    knowsPage?: boolean;
    /** Outside opening hours. Usual: say. */
    away?: "same" | "say" | "hide";
    /** Sending files. Usual: false. */
    files?: boolean;
    /** Speaking instead of typing. Usual: false. */
    speak?: boolean;
    /** Going on later. Usual: 30 days. */
    keep?: string;
    /** Small print. */
    notice?: string;
    /** Taking the conversation with them. Usual: true. */
    copy?: boolean;
  };
  "api": {
    /** Who may call it. Usual: oauth. */
    keys?: "oauth" | "key";
    /** Calls in a minute. Usual: 60. */
    rate?: number;
    /** Long work. Usual: later. */
    tell?: "wait" | "later";
  };
  "mcp": {
    /** Who may call it. Usual: oauth. */
    keys?: "oauth" | "key";
    /** Calls in a minute. Usual: 60. */
    rate?: number;
    /** Long work. Usual: later. */
    tell?: "wait" | "later";
    /** What others can use. Usual: whole. */
    shows?: "whole" | "tools" | "both";
  };
  "a2a": {
    /** Who may call it. Usual: oauth. */
    keys?: "oauth" | "key";
    /** Calls in a minute. Usual: 60. */
    rate?: number;
    /** Long work. Usual: later. */
    tell?: "wait" | "later";
    /** What others can use. Usual: whole. */
    shows?: "whole" | "tools" | "both";
  };
  "cli": {
    /** What it prints. Usual: text. */
    output?: "text" | "json";
  };
  "voice": {
    /** Voice. */
    voice?: string;
    /** How fast it speaks. In per cent. Usual: 100. */
    speed?: number;
    /** Recording calls. Usual: no. */
    record?: "no" | "ask" | "yes";
    /** Being interrupted. Usual: any. */
    interrupt?: "any" | "speech" | "dtmf" | "none";
    /** How easily it stops. Usual: medium. */
    interruptEase?: "high" | "medium" | "low";
    /** End of a sentence. In milliseconds. */
    silence?: number;
    /** When the caller says nothing. In seconds. Usual: 8. */
    quietCaller?: number;
    /** Ending a silent call. Usual: 2. */
    quietEnd?: number;
    /** Keys. Usual: true. */
    keys?: boolean;
    /** Names and numbers. Usual: true. */
    spell?: boolean;
    /** "Mhm" and "yes". Usual: true. */
    backchannel?: boolean;
    /** Words it should know. */
    words?: string[];
    /** How words are said. */
    sayAs?: Record<string, string>;
    /** When an answering machine picks up. Usual: leave. */
    machine?: "leave" | "end" | "again";
    /** The message it leaves. */
    machineSays?: string;
    /** Putting somebody through. */
    transfer?: string;
    /** Before it puts them through. Usual: tell. */
    transferSays?: "tell" | "straight";
    /** When nobody picks up. Usual: message. */
    busy?: "message" | "back" | "wait";
    /** Longest call. In minutes. Usual: 15. */
    longest?: number;
    /** When it picks up. Usual: always. */
    hours?: "always" | "closed" | "open";
    /** Sound while it looks something up. Usual: words. */
    noise?: "words" | "typing" | "none";
    /** Knowing who calls. Usual: true. */
    known?: boolean;
    /** After the call. */
    after?: ("text" | "email")[];
  };
}

/** Under `host.options`, by host. */
export interface HostSettings {
  "azure-container-apps": {
    /** Always ready. Usual: 0. */
    least?: number;
    /** At most. Usual: 5. */
    most?: number;
    /** Memory. In MB. Usual: 1024. */
    memory?: number;
    /** Processors. Usual: 0.5. */
    cpu?: number;
    /** Who can reach it. Usual: open. */
    network?: "open" | "private";
    /** Addresses let in. */
    waysIn?: string[];
    /** Where it may connect to. Usual: listed. */
    waysOut?: "listed" | "all";
    /** One address going out. Usual: false. */
    fixedAddress?: boolean;
    /** Where its keys are kept. Usual: host. */
    secrets?: "host" | "vault" | "1password";
    /** Encryption keys of your own. */
    keys?: string;
    /** Where it keeps what it knows. Usual: host. */
    store?: "host" | "yours";
    /** Address of its own. */
    domain?: string;
    /** Cost ceiling for the host. In a month, in your account's currency. */
    monthly?: number;
    /** Labels in the cloud account. */
    tags?: Record<string, string>;
    /** How long the host keeps its log. In days. Usual: 30. */
    logDays?: number;
    /** Backups. In days. Usual: 7. */
    backups?: number;
    /** A second region. */
    second?: string;
  };
  "aws-ecs": {
    /** Always ready. Usual: 0. */
    least?: number;
    /** At most. Usual: 5. */
    most?: number;
    /** Memory. In MB. Usual: 1024. */
    memory?: number;
    /** Processors. Usual: 0.5. */
    cpu?: number;
    /** Who can reach it. Usual: open. */
    network?: "open" | "private";
    /** Addresses let in. */
    waysIn?: string[];
    /** Where it may connect to. Usual: listed. */
    waysOut?: "listed" | "all";
    /** One address going out. Usual: false. */
    fixedAddress?: boolean;
    /** Where its keys are kept. Usual: host. */
    secrets?: "host" | "vault" | "1password";
    /** Encryption keys of your own. */
    keys?: string;
    /** Where it keeps what it knows. Usual: host. */
    store?: "host" | "yours";
    /** Address of its own. */
    domain?: string;
    /** Cost ceiling for the host. In a month, in your account's currency. */
    monthly?: number;
    /** Labels in the cloud account. */
    tags?: Record<string, string>;
    /** How long the host keeps its log. In days. Usual: 30. */
    logDays?: number;
    /** Backups. In days. Usual: 7. */
    backups?: number;
    /** A second region. */
    second?: string;
  };
  "gcp-cloud-run": {
    /** Always ready. Usual: 0. */
    least?: number;
    /** At most. Usual: 5. */
    most?: number;
    /** Memory. In MB. Usual: 1024. */
    memory?: number;
    /** Processors. Usual: 0.5. */
    cpu?: number;
    /** Longest answer. In seconds. Usual: 300. */
    timeout?: number;
    /** Who can reach it. Usual: open. */
    network?: "open" | "private";
    /** Addresses let in. */
    waysIn?: string[];
    /** Where it may connect to. Usual: listed. */
    waysOut?: "listed" | "all";
    /** One address going out. Usual: false. */
    fixedAddress?: boolean;
    /** Where its keys are kept. Usual: host. */
    secrets?: "host" | "vault" | "1password";
    /** Encryption keys of your own. */
    keys?: string;
    /** Where it keeps what it knows. Usual: host. */
    store?: "host" | "yours";
    /** Address of its own. */
    domain?: string;
    /** Cost ceiling for the host. In a month, in your account's currency. */
    monthly?: number;
    /** Labels in the cloud account. */
    tags?: Record<string, string>;
    /** How long the host keeps its log. In days. Usual: 30. */
    logDays?: number;
    /** Backups. In days. Usual: 7. */
    backups?: number;
    /** A second region. */
    second?: string;
  };
  "kubernetes": {
    /** Always ready. Usual: 0. */
    least?: number;
    /** At most. Usual: 5. */
    most?: number;
    /** Memory. In MB. Usual: 1024. */
    memory?: number;
    /** Processors. Usual: 0.5. */
    cpu?: number;
    /** Who can reach it. Usual: open. */
    network?: "open" | "private";
    /** Addresses let in. */
    waysIn?: string[];
    /** Where it may connect to. Usual: listed. */
    waysOut?: "listed" | "all";
    /** One address going out. Usual: false. */
    fixedAddress?: boolean;
    /** Where its keys are kept. Usual: host. */
    secrets?: "host" | "vault" | "1password";
    /** Encryption keys of your own. */
    keys?: string;
    /** Where it keeps what it knows. Usual: host. */
    store?: "host" | "yours";
    /** Address of its own. */
    domain?: string;
    /** Cost ceiling for the host. In a month, in your account's currency. */
    monthly?: number;
    /** Labels in the cloud account. */
    tags?: Record<string, string>;
    /** How long the host keeps its log. In days. Usual: 30. */
    logDays?: number;
    /** Backups. In days. Usual: 7. */
    backups?: number;
    /** A second region. */
    second?: string;
  };
  "docker": {
    /** Always ready. Usual: 0. */
    least?: number;
    /** At most. Usual: 5. */
    most?: number;
    /** Memory. In MB. Usual: 1024. */
    memory?: number;
    /** Processors. Usual: 0.5. */
    cpu?: number;
  };
  "aws-lambda": {
    /** Memory. In MB. Usual: 1024. */
    memory?: number;
    /** Longest answer. In seconds. Usual: 300. */
    timeout?: number;
    /** Who can reach it. Usual: open. */
    network?: "open" | "private";
    /** Addresses let in. */
    waysIn?: string[];
    /** Where it may connect to. Usual: listed. */
    waysOut?: "listed" | "all";
    /** One address going out. Usual: false. */
    fixedAddress?: boolean;
    /** Where its keys are kept. Usual: host. */
    secrets?: "host" | "vault" | "1password";
    /** Encryption keys of your own. */
    keys?: string;
    /** Where it keeps what it knows. Usual: host. */
    store?: "host" | "yours";
    /** Address of its own. */
    domain?: string;
    /** Cost ceiling for the host. In a month, in your account's currency. */
    monthly?: number;
    /** Labels in the cloud account. */
    tags?: Record<string, string>;
    /** How long the host keeps its log. In days. Usual: 30. */
    logDays?: number;
    /** Backups. In days. Usual: 7. */
    backups?: number;
    /** A second region. */
    second?: string;
  };
  "vercel": {
    /** Longest answer. In seconds. Usual: 300. */
    timeout?: number;
    /** Who can reach it. Usual: open. */
    network?: "open" | "private";
    /** Addresses let in. */
    waysIn?: string[];
    /** Where it may connect to. Usual: listed. */
    waysOut?: "listed" | "all";
    /** One address going out. Usual: false. */
    fixedAddress?: boolean;
    /** Where its keys are kept. Usual: host. */
    secrets?: "host" | "vault" | "1password";
    /** Encryption keys of your own. */
    keys?: string;
    /** Where it keeps what it knows. Usual: host. */
    store?: "host" | "yours";
    /** Address of its own. */
    domain?: string;
    /** Cost ceiling for the host. In a month, in your account's currency. */
    monthly?: number;
    /** Labels in the cloud account. */
    tags?: Record<string, string>;
    /** How long the host keeps its log. In days. Usual: 30. */
    logDays?: number;
    /** Backups. In days. Usual: 7. */
    backups?: number;
    /** A second region. */
    second?: string;
  };
  "azure-functions": {
    /** Longest answer. In seconds. Usual: 300. */
    timeout?: number;
    /** Who can reach it. Usual: open. */
    network?: "open" | "private";
    /** Addresses let in. */
    waysIn?: string[];
    /** Where it may connect to. Usual: listed. */
    waysOut?: "listed" | "all";
    /** One address going out. Usual: false. */
    fixedAddress?: boolean;
    /** Where its keys are kept. Usual: host. */
    secrets?: "host" | "vault" | "1password";
    /** Encryption keys of your own. */
    keys?: string;
    /** Where it keeps what it knows. Usual: host. */
    store?: "host" | "yours";
    /** Address of its own. */
    domain?: string;
    /** Cost ceiling for the host. In a month, in your account's currency. */
    monthly?: number;
    /** Labels in the cloud account. */
    tags?: Record<string, string>;
    /** How long the host keeps its log. In days. Usual: 30. */
    logDays?: number;
    /** Backups. In days. Usual: 7. */
    backups?: number;
    /** A second region. */
    second?: string;
  };
  "aws-agentcore": {
    /** Who can reach it. Usual: open. */
    network?: "open" | "private";
    /** Addresses let in. */
    waysIn?: string[];
    /** Where it may connect to. Usual: listed. */
    waysOut?: "listed" | "all";
    /** One address going out. Usual: false. */
    fixedAddress?: boolean;
    /** Where its keys are kept. Usual: host. */
    secrets?: "host" | "vault" | "1password";
    /** Encryption keys of your own. */
    keys?: string;
    /** Where it keeps what it knows. Usual: host. */
    store?: "host" | "yours";
    /** Address of its own. */
    domain?: string;
    /** Cost ceiling for the host. In a month, in your account's currency. */
    monthly?: number;
    /** Labels in the cloud account. */
    tags?: Record<string, string>;
    /** How long the host keeps its log. In days. Usual: 30. */
    logDays?: number;
    /** Backups. In days. Usual: 7. */
    backups?: number;
    /** A second region. */
    second?: string;
  };
  "cloudflare": {
    /** Who can reach it. Usual: open. */
    network?: "open" | "private";
    /** Addresses let in. */
    waysIn?: string[];
    /** Where it may connect to. Usual: listed. */
    waysOut?: "listed" | "all";
    /** One address going out. Usual: false. */
    fixedAddress?: boolean;
    /** Where its keys are kept. Usual: host. */
    secrets?: "host" | "vault" | "1password";
    /** Encryption keys of your own. */
    keys?: string;
    /** Where it keeps what it knows. Usual: host. */
    store?: "host" | "yours";
    /** Address of its own. */
    domain?: string;
    /** Cost ceiling for the host. In a month, in your account's currency. */
    monthly?: number;
    /** Labels in the cloud account. */
    tags?: Record<string, string>;
    /** How long the host keeps its log. In days. Usual: 30. */
    logDays?: number;
    /** Backups. In days. Usual: 7. */
    backups?: number;
    /** A second region. */
    second?: string;
  };
}

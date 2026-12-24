// Real products by name, so the wall can be judged. Counts and calls are made up by dev/calls.ts.
// id | name | vendor | category | does | brand colour
import type { Category } from "../../src/catalogue/types.ts";

export const LIST = `
15five|15Five|15Five|HR and payroll|Performance reviews, check-ins and goals|ff4411
adp|ADP|ADP|HR and payroll|Payroll|d0271d
bamboohr|BambooHR|BambooHR|HR and payroll|HR records for small and mid-sized companies|00aa33
cornerstone|Cornerstone OnDemand|Cornerstone|HR and payroll|Learning, performance and talent management|ff4411
deel|Deel|Deel|HR and payroll|Global hiring, contractors and payroll|212121
finch|Finch|Finch|HR and payroll|One connection to many employment systems|6b6b6b
gusto|Gusto|Gusto|HR and payroll|Payroll and benefits for small companies|f45d48
hibob|HiBob|HiBob|HR and payroll|People records|e42c51
paychex|Paychex Flex|Paychex|HR and payroll|Payroll and HR for companies|004b8d
paylocity|Paylocity|Paylocity|HR and payroll|Payroll and HR for companies|ff7711
personio|Personio|Personio|HR and payroll|HR, absence and recruiting management|000000
remote|Remote|Remote|HR and payroll|Employing and paying people across countries|aaee00
rippling|Rippling|Rippling|HR and payroll|People, pay and devices|502d3c
sap-successfactors|SuccessFactors|SAP|HR and payroll|People and reviews|0070f2
ukg|UKG|UKG|HR and payroll|Time and payroll|005151
when-i-work|When I Work|When I Work|HR and payroll|Staff rotas, shifts and time clocks|51a33d
workday|Workday|Workday|HR and payroll|HR, payroll, finance and planning for large companies|002266
basware|Basware|Basware|Finance and ERP|Purchase to pay and invoice processing|6b6b6b
bill|BILL|BILL|Finance and ERP|Pay bills, send invoices, manage spend|ff5500
chargebee|Chargebee|Chargebee|Finance and ERP|Run subscription billing and invoices|ff6633
codat|Codat|Codat|Finance and ERP|One API over many accounting systems|ddee00
coupa|Coupa|Coupa|Finance and ERP|Purchasing and invoices|0067b1
dinero|Dinero|Visma|Finance and ERP|Accounting and invoicing for Danish businesses|0055ff
dynamics-365-business-central|Dynamics 365 Business Central|Microsoft|Finance and ERP|Accounting and ERP for smaller companies|00aaee
e-conomic|e-conomic|Visma|Finance and ERP|Accounting for Danish and Nordic businesses|6b6b6b
fatture-in-cloud|Fatture in Cloud|TeamSystem|Finance and ERP|Italian electronic invoicing and bookkeeping|ee6644
freeagent|FreeAgent|FreeAgent|Finance and ERP|Accounts for freelancers|2e7bcf
freshbooks|FreshBooks|FreshBooks|Finance and ERP|Invoices and time|0075dd
hmrc|HMRC|HM Revenue and Customs|Finance and ERP|File and check UK tax|6b6b6b
invoice-ninja|Invoice Ninja|Invoice Ninja|Finance and ERP|Invoicing, quotes, expenses and payments|000000
lago|Lago|Lago|Finance and ERP|Meter usage and bill subscriptions|dadada
medius|Medius|Medius|Finance and ERP|Accounts payable and invoice automation|ee0000
merge|Merge|Merge|Finance and ERP|One API over many accounting systems|e3e3e3
moneybird|Moneybird|Moneybird|Finance and ERP|Bookkeeping and invoicing for small businesses|2299ff
netsuite|NetSuite|Oracle|Finance and ERP|Accounting, orders, stock and CRM for growing companies|113344
odoo|Odoo|Odoo|Finance and ERP|Sales, stock and accounts|714b67
oracle-fusion|Oracle Fusion Cloud|Oracle|Finance and ERP|Finance, purchasing, supply chain, projects, HR and sales for large companies|ee1122
payhawk|Payhawk|Payhawk|Finance and ERP|Company cards, expenses and payments|aaee88
pennylane|Pennylane|Pennylane|Finance and ERP|Accounting and finance management for companies|003333
precoro|Precoro|Precoro|Finance and ERP|Purchase requests, orders and supplier invoices|44bbff
quickbooks-online|QuickBooks|Intuit|Finance and ERP|Accounting for small companies|2ca01c
recurly|Recurly|Recurly|Finance and ERP|Run subscription billing and invoices|6b6b6b
rutter|Rutter|Rutter|Finance and ERP|One API over accounting and commerce systems|343434
sage-accounting|Sage Accounting|Sage|Finance and ERP|Accounts, VAT and invoices|00d639
sage-intacct|Sage Intacct|Sage|Finance and ERP|Finance for mid-size companies|00a65c
sap-business-bydesign|SAP Business ByDesign|SAP|Finance and ERP|Cloud ERP for mid-sized companies|00aaee
sap-s4hana|SAP S/4HANA|SAP|Finance and ERP|Finance, supply and manufacturing|0070f2
sevdesk|sevdesk|sevdesk|Finance and ERP|Invoicing and bookkeeping for small businesses|ff5533
spendesk|Spendesk|Spendesk|Finance and ERP|Company spending, cards and invoice payments|5500dd
tripletex|Tripletex|Visma|Finance and ERP|Accounting, payroll and projects for companies|000055
twinfield|Twinfield|Wolters Kluwer|Finance and ERP|Online accounting for businesses and accountants|6b6b6b
visma-eaccounting|Visma eAccounting (Spiris)|Visma|Finance and ERP|Bookkeeping and invoicing for small businesses|6b6b6b
visma-net|Visma.net ERP|Visma|Finance and ERP|Finance and ERP for mid-sized companies|7755ff
xero|Xero|Xero|Finance and ERP|Accounting, invoicing and payroll for small companies|13b5ea
zoho-books|Zoho Books|Zoho|Finance and ERP|Accounting for small and growing businesses|0066dd
zoho-inventory|Zoho Inventory|Zoho|Finance and ERP|Stock, orders and purchasing|ffbb11
zuora|Zuora|Zuora|Finance and ERP|Subscription billing, payments and revenue|113322
affinity|Affinity|Affinity|CRM and sales|Relationship CRM for deal teams|6b6b6b
apollo|Apollo.io|Apollo|CRM and sales|Find prospects and run sales outreach|ffcc44
attio|Attio|Attio|CRM and sales|Flexible CRM with custom objects|000000
blackbaud|Blackbaud SKY|Blackbaud|CRM and sales|Fundraising, finance and church management records|6b6b6b
chorus|Chorus|ZoomInfo|CRM and sales|Record and analyse sales conversations|6b6b6b
close|Close|Close|CRM and sales|Sales CRM with calling and email|ffbb00
copper|Copper|Copper|CRM and sales|CRM for teams using Google Workspace|6b6b6b
dynamics-365-sales|Dynamics 365|Microsoft|CRM and sales|Customers and sales|0b53ce
folk|folk|folk|CRM and sales|Lightweight CRM for contacts and deals|6b6b6b
gong|Gong|Gong|CRM and sales|Call recordings and deals|8039e9
google-people|Google Contacts|Google|CRM and sales|Contacts and directory profiles|ee4433
highlevel|HighLevel|HighLevel|CRM and sales|Agency CRM, marketing and booking platform|6b6b6b
hubspot|HubSpot|HubSpot|CRM and sales|CRM, marketing, service tickets and website pages|ff7a59
insightly|Insightly|Insightly|CRM and sales|CRM with project tracking|6b6b6b
keap|Keap|Keap|CRM and sales|CRM and marketing automation for small business|33aa33
lusha|Lusha|Lusha|CRM and sales|Business contact and company data|5500ff
microsoft-partner-center|Microsoft Partner Center|Microsoft|CRM and sales|Manage co-sell referrals and partner leads|00aaee
neon-crm|Neon CRM|Neon One|CRM and sales|Donor, member and event records for charities|6b6b6b
outreach|Outreach|Outreach|CRM and sales|Sales engagement sequences and pipeline|6b6b6b
pipedrive|Pipedrive|Pipedrive|CRM and sales|Sales pipeline CRM for small teams|007733
salesflare|Salesflare|Salesflare|CRM and sales|Automated CRM for small business sales|0055ff
salesforce|Salesforce|Salesforce|CRM and sales|Accounts, contacts, deals, cases and campaigns|00a1e0
salesloft|Salesloft|Salesloft|CRM and sales|Sales engagement cadences, calls and email|55ee77
suitecrm|SuiteCRM|SalesAgility|CRM and sales|Open source CRM run on your server|6b6b6b
zoho-crm|Zoho CRM|Zoho|CRM and sales|Sales CRM for leads, contacts and deals|0066bb
zoominfo|ZoomInfo|ZoomInfo|CRM and sales|Company and contact data for sales|6b6b6b
datto-rmm|Datto RMM|Datto (Kaseya)|Service desk|Monitor and manage computers remotely|0088cc
jira-service-management|Jira Service Management|Atlassian|Service desk|Run service requests, alerts, on-call and assets|2288ff
kaseya-bms|Kaseya BMS|Kaseya|Service desk|Run tickets, projects and billing for IT providers|3333ff
ninjaone|NinjaOne|NinjaOne|Service desk|Monitor and manage devices and IT tickets|003355
servicenow|ServiceNow|ServiceNow|Service desk|Incidents, changes, requests, assets and staff cases for large companies|002244
snipe-it|Snipe-IT|Grokability|Service desk|Track IT assets, licences and who has them|ffddcc
topdesk|TOPdesk|TOPdesk|Service desk|Manage incidents, changes, assets and facilities|6b6b6b
zendesk|Zendesk|Zendesk|Service desk|Handle customer support tickets and conversations|03363d
aha|Aha!|Aha! Labs|Work management|Product roadmaps and idea management|6b6b6b
airtable|Airtable|Airtable|Work management|Tables and records|18bfff
asana|Asana|Asana|Work management|Tasks and projects for teams|f06a6a
autodesk|Autodesk Platform Services and Construction Cloud|Autodesk|Work management|Manage design files and construction projects|6b6b6b
basecamp|Basecamp|37signals|Work management|Projects, to-dos and messages for teams|1d2d35
clickup|ClickUp|ClickUp|Work management|Tasks, docs and goals for teams|7b68ee
clio|Clio|Clio|Work management|Manage law firm matters, clients and billing|6b6b6b
clockify|Clockify|CAKE.com|Work management|Time tracking and timesheets|03a9f4
figma|Figma|Figma|Work management|Design and prototype screens together|f24e1e
google-tasks|Google Tasks|Google|Work management|Personal to-do lists|2684fc
jira|Jira|Atlassian|Work management|Issues, projects, boards, sprints and service requests|2684ff
lawvu|LawVu|LawVu|Work management|Manage in-house legal matters, contracts and invoices|6b6b6b
linear|Linear|Linear|Work management|Issue tracking for product teams|5e6ad2
miro|Miro|Miro|Work management|Online whiteboards for team planning|050038
monday|monday.com|monday.com|Work management|Boards for tracking team work|ff2255
openproject|OpenProject|OpenProject|Work management|Open source project management|0770b8
primavera-p6|Oracle Primavera P6 EPPM|Oracle|Work management|Plan and schedule large projects|6b6b6b
procore|Procore|Procore|Work management|Run construction projects, costs and site records|6b6b6b
productboard|Productboard|Productboard|Work management|Product feedback and roadmaps|0077ff
shortcut|Shortcut|Shortcut Software|Work management|Issue tracking for software teams|494bcb
smartsheet|Smartsheet|Smartsheet|Work management|Spreadsheet-style project and work tracking|003355
smokeball|Smokeball|Smokeball|Work management|Run small law firm cases and billing|6b6b6b
tempo|Tempo|Tempo|Work management|Time tracking and planning for Jira|ff5522
todoist|Todoist|Doist|Work management|Tasks|e44332
trello|Trello|Atlassian|Work management|Card boards for simple project tracking|0052cc
wrike|Wrike|Wrike|Work management|Project planning and work tracking|6b6b6b
azure-communication-services|Azure Communication Services|Microsoft|Messages and meetings|Send texts and chats, run calls|6b6b6b
azure-communication-email|Azure Communication Services Email|Microsoft|Messages and meetings|Send email from business applications|33bbee
azure-service-bus|Azure Service Bus|Microsoft|Messages and meetings|Send and receive queued business messages|6b6b6b
bandwidth|Bandwidth|Bandwidth|Messages and meetings|Calls, texts, phone numbers and emergency services|6b6b6b
bird|Bird|Bird|Messages and meetings|Send email, texts and chat messages|2b2b2b
blackboard-collaborate|Blackboard Collaborate|Anthology|Messages and meetings|Run online classes, sessions and recordings|6b6b6b
calendly|Calendly|Calendly|Messages and meetings|Bookings|006bff
copilot-studio-direct-line|Copilot Studio Direct Line|Microsoft|Messages and meetings|Chat with a published agent from anywhere|00aaee
dialpad|Dialpad|Dialpad|Messages and meetings|Business phone, contact centre and texting|dd2288
discord|Discord|Discord|Messages and meetings|Community servers, channels and messages|5865f2
gmail|Gmail|Google|Messages and meetings|Email for people and teams|ea4335
google-calendar|Google Calendar|Google|Messages and meetings|Shared calendars, events and room booking|4285f4
google-chat|Google Chat|Google|Messages and meetings|Team messaging in spaces|34a853
google-meet|Google Meet|Google|Messages and meetings|Video meetings, recordings and transcripts|00897b
govuk-notify|GOV.UK Notify|UK Government Digital Service|Messages and meetings|Send government emails, texts and letters|6b6b6b
infobip|Infobip|Infobip|Messages and meetings|Texts, WhatsApp, email, voice and chat|99bbff
knock|Knock|Knock|Messages and meetings|Run product notifications across channels|6b6b6b
line|LINE|LY Corporation|Messages and meetings|Business messages to customers on LINE|00c300
microsoft-bot-connector|Microsoft Bot Connector (Teams bots)|Microsoft|Messages and meetings|Send and receive bot messages in Teams|00aaee
bot-framework|Microsoft Bot Framework|Microsoft|Messages and meetings|Bots that talk in Teams and other channels|00aaee
microsoft-graph|Microsoft Graph|Microsoft|Messages and meetings|Outlook mail and calendar, Teams, SharePoint, OneDrive, Planner, Excel and Entra users and groups|00aaee
ringcentral|RingCentral|RingCentral|Messages and meetings|Business phone, texts, team messaging and meetings|6b6b6b
rocket-chat|Rocket.Chat|Rocket.Chat|Messages and meetings|Self-hosted team chat and customer conversations|f5455c
signal-cli|Signal gateway (signal-cli REST API)|bbernhard (community)|Messages and meetings|Send and receive Signal messages yourself|6b6b6b
sinch|Sinch|Sinch|Messages and meetings|Conversations, voice, numbers, fax and verification|6b6b6b
slack|Slack|Salesforce|Messages and meetings|Team messages, channels, files and lists|4a154b
telegram|Telegram|Telegram|Messages and meetings|Messages|26a5e4
telnyx|Telnyx|Telnyx|Messages and meetings|Texts, call control, numbers and SIP trunks|00eeaa
twilio|Twilio|Twilio|Messages and meetings|Texts, calls, WhatsApp and verification codes|f22f46
vonage|Vonage|Vonage|Messages and meetings|Texts, voice calls, video and verification|000000
webex|Webex|Cisco|Messages and meetings|Meetings, messaging and cloud phone calls|000000
whatsapp|WhatsApp Business Cloud API|Meta|Messages and meetings|Business messages to customers on WhatsApp|0066ff
zoom|Zoom|Zoom|Messages and meetings|Meetings, phone calls, chat and webinars|0b5cff
zulip|Zulip|Kandra Labs|Messages and meetings|Team chat organised by topic|6492fe
alfresco|Alfresco|Hyland|Documents and files|Manage enterprise documents and processes|111155
azure-blob-storage|Azure Blob Storage|Microsoft|Documents and files|Store and share files and data|6b6b6b
box|Box|Box|Documents and files|Company file storage, sharing and governance|0061d5
confluence|Confluence|Atlassian|Documents and files|Team wiki pages and spaces|172b4d
contentstack|Contentstack|Contentstack|Documents and files|Manage and deliver website content|e74c3d
directus|Directus|Directus|Documents and files|Content and data backend over a database|263238
dropbox|Dropbox|Dropbox|Documents and files|Store, share and sync files|0061ff
egnyte|Egnyte|Egnyte|Documents and files|Share and govern company files|00968f
everlaw|Everlaw|Everlaw|Documents and files|Review documents and evidence for litigation|6b6b6b
google-docs|Google Docs|Google|Documents and files|Write and edit shared documents|4285f4
google-drive|Google Drive|Google|Documents and files|Store, share and label files|4285f4
google-forms|Google Forms|Google|Documents and files|Collect answers with online forms|7248b9
google-keep|Google Keep|Google|Documents and files|Shared notes and checklists|ffbb00
google-sheets|Google Sheets|Google|Documents and files|Work in shared spreadsheets|34a853
google-slides|Google Slides|Google|Documents and files|Build shared slide presentations|fbbc04
imagekit|ImageKit|ImageKit|Documents and files|Store, transform and deliver images|0055dd
laserfiche|Laserfiche|Laserfiche|Documents and files|Store documents and run records workflows|ee5500
nextcloud|Nextcloud|Nextcloud|Documents and files|Self-hosted files, sharing and collaboration|0082c9
notion|Notion|Notion|Documents and files|Team wiki, documents and databases|fff
opentext|OpenText Core Content|OpenText|Documents and files|Manage business documents and workspaces|000000
sanity|Sanity|Sanity|Documents and files|Manage structured content for sites and apps|0d0e12
uploadcare|Uploadcare|Uploadcare|Documents and files|Upload, process and deliver files|ffcc33
webflow|Webflow|Webflow|Documents and files|Build websites and manage their content|4353ff
adobe-commerce|Adobe Commerce (Magento)|Adobe|Commerce|Run online shops, catalogue and orders|6b6b6b
akeneo|Akeneo PIM|Akeneo|Commerce|Manage product information for every channel|6b6b6b
amazon-seller|Amazon Selling Partner|Amazon|Commerce|Sell on Amazon: listings, orders, stock|6b6b6b
bigcommerce|BigCommerce|BigCommerce|Commerce|Run an online shop and its catalogue|6b6b6b
canada-post|Canada Post|Canada Post|Commerce|Ship, rate and track Canadian parcels|6b6b6b
commercetools|commercetools|commercetools|Commerce|Headless commerce: products, carts and orders|6b6b6b
dhl|DHL Parcel|DHL|Commerce|Create Benelux parcel labels and pickups|6b6b6b
ebay|eBay|eBay|Commerce|List and sell goods on eBay|6b6b6b
elastic-path|Elastic Path|Elastic Path|Commerce|Headless commerce: catalogue, carts and orders|6b6b6b
etsy|Etsy|Etsy|Commerce|Sell handmade and vintage goods|6b6b6b
google-merchant|Google Merchant Center|Google|Commerce|List products for sale on Google|ee4433
inflow|inFlow Inventory|inFlow|Commerce|Track stock, purchases and sales orders|6b6b6b
inpost|InPost|InPost Group|Commerce|Send parcels to lockers and pickup points|6b6b6b
lightspeed|Lightspeed Retail X-Series|Lightspeed|Commerce|Sell in shops and manage stock|6b6b6b
linnworks|Linnworks|Linnworks|Commerce|Run orders and stock across sales channels|6b6b6b
medusa|Medusa|Medusa|Commerce|Open source commerce: products and orders|6b6b6b
postnl|PostNL|PostNL|Commerce|Create Dutch parcel labels and check status|6b6b6b
printful|Printful|Printful|Commerce|Print and ship merchandise on demand|6b6b6b
project44|project44|project44|Commerce|Track freight and get carrier quotes|6b6b6b
royal-mail|Royal Mail Click & Drop|Royal Mail|Commerce|Import orders and print postage labels|6b6b6b
saleor|Saleor|Saleor|Commerce|Headless shop: products, checkout and orders|6b6b6b
salesforce-commerce-cloud|Salesforce Commerce Cloud (B2C)|Salesforce|Commerce|Run large retail storefronts and orders|6b6b6b
sendcloud|Sendcloud|Sendcloud|Commerce|Ship online orders through many carriers|6b6b6b
shipbob|ShipBob|ShipBob|Commerce|Run outsourced warehousing and order fulfilment|6b6b6b
shipengine|ShipEngine|ShipStation|Commerce|Rate, label and track parcels|6b6b6b
shippo|Shippo|Shippo|Commerce|Compare rates and print shipping labels|6b6b6b
shipstation|ShipStation|Auctane|Commerce|Manage orders and print shipping labels|6b6b6b
shopify|Shopify|Shopify|Commerce|Run an online shop and its orders|6b6b6b
shopware|Shopware|Shopware|Commerce|Run online shops and their catalogue|6b6b6b
spree|Spree Commerce|Spree|Commerce|Open source shop and marketplace platform|6b6b6b
terminal49|Terminal49|Terminal49|Commerce|Track shipping containers and terminal holds|6b6b6b
ups|UPS|United Parcel Service|Commerce|Ship, rate and track parcels|6b6b6b
usps|USPS|United States Postal Service|Commerce|Buy postage, ship and track US mail|6b6b6b
vtex|VTEX|VTEX|Commerce|Run online shops and marketplaces|6b6b6b
woocommerce|WooCommerce|Automattic|Commerce|Online shop on WordPress|7f54b3
adyen|Adyen|Adyen|Payments and banking|Take card and local payments worldwide|0abf53
airwallex|Airwallex|Airwallex|Payments and banking|Global accounts, payments and cards|6b6b6b
authorize-net|Authorize.net|Visa|Payments and banking|Card payment gateway for small businesses|6b6b6b
berlin-group|Berlin Group openFinance|The Berlin Group|Payments and banking|European bank account and payment standard|3333cc
braintree|Braintree|PayPal|Payments and banking|Take card and wallet payments online|000000
brex|Brex|Brex|Payments and banking|Company cards, expenses and business accounts|212121
checkout|Checkout.com|Checkout.com|Payments and banking|Accept and pay out money online|6b6b6b
column|Column|Column|Payments and banking|A bank built for developers|6b6b6b
currencycloud|Currencycloud|Currencycloud (Visa)|Payments and banking|Currency exchange and international payments|6b6b6b
cybersource|Cybersource|Visa|Payments and banking|Process card payments and screen for fraud|6b6b6b
dwolla|Dwolla|Dwolla|Payments and banking|Send and collect bank transfers|6b6b6b
finicity|Finicity|Mastercard|Payments and banking|US bank data for lending and payments|6b6b6b
flutterwave|Flutterwave|Flutterwave|Payments and banking|Take payments and send money across Africa|ff9900
givebutter|Givebutter|Givebutter|Payments and banking|Fundraising campaigns, donations and supporters|6b6b6b
gocardless|GoCardless|GoCardless|Payments and banking|Collect payments straight from bank accounts|6b6b6b
govuk-pay|GOV.UK Pay|UK Government Digital Service|Payments and banking|Take and refund government payments|6b6b6b
increase|Increase|Increase|Payments and banking|Bank accounts, transfers and card issuing|112233
justgiving|JustGiving|Blackbaud|Payments and banking|Online fundraising pages and donations|6b6b6b
klarna|Klarna|Klarna|Payments and banking|Pay later|ffb3c7
lithic|Lithic|Lithic|Payments and banking|Issue payment cards and manage accounts|6b6b6b
marqeta|Marqeta|Marqeta|Payments and banking|Issue payment cards and control spending|220044
mercado-pago|Mercado Pago|Mercado Libre|Payments and banking|Take payments across Latin America|00b1ea
modern-treasury|Modern Treasury|Modern Treasury|Payments and banking|Move money and reconcile bank payments|008866
mollie|Mollie|Mollie|Payments and banking|Take European online payments and subscriptions|6b6b6b
moov|Moov|Moov Financial|Payments and banking|Accept, store and send money|000000
mx|MX|MX Technologies|Payments and banking|Connect and clean up financial data|1c1c1c
open-banking-uk|Open Banking UK standard|Open Banking Limited|Payments and banking|UK bank account access and payment standard|113333
paddle|Paddle|Paddle|Payments and banking|Sell software with tax and billing handled|fddd35
paypal|PayPal|PayPal|Payments and banking|Take payments, send invoices and payouts|002991
paystack|Paystack|Paystack|Payments and banking|Take payments and send transfers in Africa|6b6b6b
plaid|Plaid|Plaid|Payments and banking|Connect bank accounts and read transactions|002222
revolut-business|Revolut Business|Revolut|Payments and banking|Business accounts, payments and card acceptance|6b6b6b
square|Square|Block|Payments and banking|Point of sale, payments, orders and catalogue|3e4348
starling|Starling Bank|Starling Bank|Payments and banking|Business bank accounts and payments|6935d3
stripe|Stripe|Stripe|Payments and banking|Card payments, subscriptions, invoices and payouts|635bff
sumup|SumUp|SumUp|Payments and banking|Take card payments in person and online|1e1c1c
tink|Tink|Tink (Visa)|Payments and banking|Open banking account data and payments|6b6b6b
truelayer|TrueLayer|TrueLayer|Payments and banking|Open banking payments and account data|050505
unit|Unit|Unit|Payments and banking|Banking and cards inside your product|6b6b6b
wise|Wise|Wise|Payments and banking|Send and receive money across borders|88ee55
worldpay|Worldpay|Worldpay|Payments and banking|Take card payments and send payouts|6b6b6b
yapily|Yapily|Yapily|Payments and banking|Open banking account access and payments|6b6b6b
activecampaign|ActiveCampaign|ActiveCampaign|Marketing|Email and automation|004cff
ahrefs|Ahrefs|Ahrefs|Marketing|Research search rankings, keywords and backlinks|6b6b6b
airship|Airship|Airship|Marketing|Send app notifications and wallet passes|6b6b6b
amazon-ads|Amazon Ads|Amazon|Marketing|Run and report on Amazon advertising|6b6b6b
beehiiv|beehiiv|beehiiv|Marketing|Publish and grow email newsletters|6b6b6b
bitly|Bitly|Bitly|Marketing|Shorten links and measure their clicks|6b6b6b
braze|Braze|Braze|Marketing|Send customer messages across many channels|6b6b6b
brevo|Brevo|Brevo|Marketing|Email, text and customer marketing|6b6b6b
customer-io|Customer.io|Customer.io|Marketing|Send messages triggered by customer behaviour|6b6b6b
getresponse|GetResponse|GetResponse|Marketing|Email marketing with landing pages|6b6b6b
google-ads|Google Ads|Google|Marketing|Run and report on paid advertising|4285f4
google-analytics|Google Analytics|Google|Marketing|Measure website and app traffic|e37400
google-business-profile|Google Business Profile|Google|Marketing|Manage business listings shown on Google|ee4433
google-search-console|Google Search Console|Google|Marketing|Check how a site appears in search|458cf5
google-tag-manager|Google Tag Manager|Google|Marketing|Manage tracking tags on websites|246fdb
iterable|Iterable|Iterable|Marketing|Send cross-channel marketing messages|6b6b6b
kit|Kit|Kit|Marketing|Email newsletters for online creators|6b6b6b
klaviyo|Klaviyo|Klaviyo|Marketing|Email and text marketing for shops|6b6b6b
linkedin|LinkedIn|Microsoft|Marketing|Company pages and posts|0a66c2
loops|Loops|Loops|Marketing|Email for software companies|6b6b6b
mailchimp|Mailchimp|Intuit|Marketing|Send email campaigns to audience lists|6b6b6b
mailchimp-transactional|Mailchimp Transactional|Intuit|Marketing|Send transactional email from applications|6b6b6b
mailgun|Mailgun|Sinch|Marketing|Send, receive and check email by API|6b6b6b
mailjet|Mailjet|Sinch|Marketing|Send marketing and transactional email|6b6b6b
mailtrap|Mailtrap|Mailtrap|Marketing|Send and test email|6b6b6b
marketo-engage|Marketo Engage|Adobe|Marketing|Automate business-to-business marketing|6b6b6b
meta|Meta Graph and Marketing API|Meta|Marketing|Run Facebook and Instagram ads and pages|6b6b6b
microsoft-advertising|Microsoft Advertising|Microsoft|Marketing|Run and report on search ad campaigns|00aaee
onesignal|OneSignal|OneSignal|Marketing|Send push, email and text notifications|6b6b6b
pinterest|Pinterest|Pinterest|Marketing|Manage pins, boards, catalogues and ads|6b6b6b
postmark|Postmark|ActiveCampaign|Marketing|Deliver transactional email from applications|6b6b6b
resend|Resend|Resend|Marketing|Send email for developers|6b6b6b
salesforce-marketing-cloud|Salesforce Marketing Cloud|Salesforce|Marketing|Run large scale marketing journeys|6b6b6b
semrush|Semrush|Semrush|Marketing|Connect apps to Semrush App Center|6b6b6b
sendgrid|SendGrid|Twilio|Marketing|Send email and run email campaigns|ff2244
snapchat|Snapchat Ads|Snap|Marketing|Send conversion events to Snapchat ads|6b6b6b
sparkpost|SparkPost|Bird|Marketing|Deliver large volumes of email|6b6b6b
surveymonkey|SurveyMonkey|SurveyMonkey|Marketing|Surveys|00bf6f
tiktok|TikTok API for Business|TikTok|Marketing|Run and report on TikTok ad campaigns|6b6b6b
typeform|Typeform|Typeform|Marketing|Forms|262627
x|X (Twitter) API v2|X|Marketing|Post, search and manage X accounts|6b6b6b
youtube|YouTube|Google|Marketing|Publish videos and read channel figures|ff0000
ashby|Ashby|Ashby|Recruiting|Track candidates, jobs, interviews and offers|4433cc
checkr|Checkr|Checkr|Recruiting|Order and track employee background checks|3f3f3f
greenhouse|Greenhouse|Greenhouse Software|Recruiting|Track candidates, jobs, interviews and offers|22aa77
jazzhr|JazzHR|Employ|Recruiting|Hiring and applicant tracking for small companies|bb77dd
jobadder|JobAdder|JobAdder|Recruiting|Manage recruitment agency candidates, jobs, placements|0055ff
lever|Lever|Employ|Recruiting|Jobs and candidates|6b7280
smartrecruiters|SmartRecruiters|SmartRecruiters|Recruiting|Jobs and candidates|68ab40
sterling|Sterling|First Advantage|Recruiting|Order and track candidate background screenings|008855
teamtailor|Teamtailor|Teamtailor|Recruiting|Run career sites and track job applicants|ff99ee
workable|Workable|Workable|Recruiting|Jobs and candidates|009d7c
1password|1Password|1Password|Identity and security|Shared passwords, secrets and sign-in reports|6b6b6b
abnormal|Abnormal Security|Abnormal AI|Identity and security|Catch and review malicious email|6b6b6b
auth0|Auth0|Okta|Identity and security|Customer sign-in and user accounts|6b6b6b
authentik|authentik|Authentik Security|Identity and security|Open source sign-in and user management|6b6b6b
azure-key-vault|Azure Key Vault|Microsoft|Identity and security|Keep secrets, keys and certificates|6b6b6b
beyondtrust|BeyondTrust Remote Support|BeyondTrust|Identity and security|Remote support and privileged access|6b6b6b
cisco-meraki|Cisco Meraki|Cisco|Identity and security|Manage cloud networks, switches and cameras|6b6b6b
cisco-umbrella|Cisco Umbrella and Secure Access|Cisco|Identity and security|Block risky web traffic for staff|6b6b6b
clerk|Clerk|Clerk|Identity and security|Sign-in and user management for apps|6b6b6b
google-cloud-identity|Cloud Identity|Google|Identity and security|Manage identities, groups and devices|ee4433
crowdstrike|CrowdStrike|CrowdStrike|Identity and security|Device protection|e01f3d
cyberark|CyberArk Conjur|CyberArk|Identity and security|Stores and hands out application secrets|6b6b6b
delinea|Delinea Platform|Delinea|Identity and security|Privileged access and secret storage|6b6b6b
descope|Descope|Descope|Identity and security|Sign-in and user management for apps|6b6b6b
elastic-security|Elastic Security|Elastic|Identity and security|Detect and investigate threats in logs|6b6b6b
fusionauth|FusionAuth|FusionAuth|Identity and security|Sign-in and user management you host|6b6b6b
google-vault|Google Vault|Google|Identity and security|Retention, legal holds and eDiscovery|ee4433
google-workspace-admin|Google Workspace Admin|Google|Identity and security|Manage users, groups, devices and licences|ee4433
hashicorp-vault|HashiCorp Vault|HashiCorp|Identity and security|Stores secrets and issues short-lived credentials|6b6b6b
infisical|Infisical|Infisical|Identity and security|Stores application secrets and certificates|6b6b6b
jamf|Jamf|Jamf|Identity and security|Manage and secure Apple devices at work|0066ee
jumpcloud|JumpCloud|JumpCloud|Identity and security|Users, devices and sign-in for companies|6b6b6b
keycloak|Keycloak|Keycloak project (CNCF)|Identity and security|Open source sign-in and user management|6b6b6b
microsoft-purview|Microsoft Purview|Microsoft|Identity and security|Catalogue, classify and govern company data|00aaee
microsoft-sentinel|Microsoft Sentinel|Microsoft|Identity and security|Collect security alerts and investigate incidents|00aaee
okta|Okta|Okta|Identity and security|Staff sign-in, users, groups and apps|6b6b6b
onetrust|OneTrust|OneTrust|Identity and security|Privacy, consent and risk compliance|6b6b6b
ory|Ory|Ory|Identity and security|Open source identity, sign-in and permissions|6b6b6b
palo-alto-sase|Palo Alto Networks Strata and Prisma SASE|Palo Alto Networks|Identity and security|Manage firewalls and secure remote access|6b6b6b
ping-identity|PingOne|Ping Identity|Identity and security|Sign-in, users and access for businesses|6b6b6b
palo-alto-prisma-cloud|Prisma Cloud|Palo Alto Networks|Identity and security|Check cloud accounts for security risks|6b6b6b
palo-alto-prisma-compute|Prisma Cloud Compute|Palo Alto Networks|Identity and security|Protect containers, hosts and serverless apps|6b6b6b
sailpoint|SailPoint Identity Security Cloud|SailPoint|Identity and security|Controls and reviews who has access|6b6b6b
semgrep|Semgrep|Semgrep|Identity and security|Scan source code for security bugs|6b6b6b
splunk-cloud|Splunk Cloud Platform|Cisco (Splunk)|Identity and security|Administer a Splunk Cloud search stack|6b6b6b
stytch|Stytch|Stytch|Identity and security|Passwordless and company sign-in for apps|6b6b6b
tenable|Tenable|Tenable|Identity and security|Scan for and track security weaknesses|6b6b6b
tines|Tines|Tines|Identity and security|Automate security team workflows|6b6b6b
vanta|Vanta|Vanta|Identity and security|Tracks security compliance and audit evidence|6b6b6b
wazuh|Wazuh|Wazuh|Identity and security|Monitor servers and laptops for threats|6b6b6b
workos|WorkOS|WorkOS|Identity and security|Company sign-in and directory sync for apps|6b6b6b
argo-cd|Argo CD|Argo Project|Developer tools|Deploys applications to Kubernetes from Git|6b6b6b
axiom|Axiom|Axiom|Developer tools|Store and query logs and events|6b6b6b
azure-ai-services|Azure AI Services|Microsoft|Developer tools|Read documents, speech, images and language|6b6b6b
azure-app-configuration|Azure App Configuration data|Microsoft|Developer tools|Read and change application settings|6b6b6b
azure-container-registry|Azure Container Registry data|Microsoft|Developer tools|Browse and manage container images|6b6b6b
azure-devops|Azure DevOps|Microsoft|Developer tools|Plan work, host code, run pipelines|0078d4
azure-event-grid|Azure Event Grid|Microsoft|Developer tools|Publish and receive business events|6b6b6b
backstage|Backstage|Spotify (CNCF)|Developer tools|Developer portal and software catalogue|6b6b6b
better-stack|Better Stack|Better Stack|Developer tools|Uptime checks, on-call and logs|6b6b6b
bitbucket|Bitbucket Cloud|Atlassian|Developer tools|Git repositories, pull requests and pipelines|6b6b6b
checkly|Checkly|Checkly|Developer tools|Scripted checks for sites and APIs|6b6b6b
circleci|CircleCI|CircleCI|Developer tools|Builds and deploys|343434
codecov|Codecov|Sentry|Developer tools|Reports test coverage for code changes|6b6b6b
coralogix|Coralogix|Coralogix|Developer tools|Logs, metrics, traces and alerting|6b6b6b
datadog|Datadog|Datadog|Developer tools|Monitors servers, applications and logs|6b6b6b
docker|Docker|Docker|Developer tools|Container images, registries and running containers|6172ff
firehydrant|FireHydrant|FireHydrant|Developer tools|Manage incidents, runbooks and on-call|6b6b6b
forgejo|Forgejo|Forgejo|Developer tools|Self-hosted Git repositories and issue tracking|6b6b6b
gitea|Gitea|Gitea|Developer tools|Self-hosted Git repositories and issue tracking|6b6b6b
github|GitHub|GitHub|Developer tools|Code, pull requests, issues and builds|181717
gitlab|GitLab|GitLab|Developer tools|Code hosting, pipelines and issue tracking|6b6b6b
google-apps-script|Google Apps Script|Google|Developer tools|Scripts that automate Workspace|4285f4
grafana|Grafana|Grafana Labs|Developer tools|Dashboards and alerts for monitoring|6b6b6b
honeycomb|Honeycomb|Honeycomb|Developer tools|Trace and query how applications behave|6b6b6b
incident-io|incident.io|incident.io|Developer tools|Run incidents, on-call and status pages|ff5533
kibana|Kibana|Elastic|Developer tools|Dashboards, alerts and cases over Elastic data|6b6b6b
logicmonitor|LogicMonitor|LogicMonitor|Developer tools|Monitor servers, networks and cloud resources|6b6b6b
logz-io|Logz.io|Logz.io|Developer tools|Hosted logs, metrics and traces|6b6b6b
azure-ai-foundry|Microsoft Foundry|Microsoft|Developer tools|Build and run AI agents and models|6b6b6b
netlify|Netlify|Netlify|Developer tools|Builds and hosts websites|6b6b6b
new-relic|New Relic|New Relic|Developer tools|Monitoring|1ce783
npm|npm Registry|npm (GitHub)|Developer tools|Publishes and manages JavaScript packages|6b6b6b
opsgenie|Opsgenie|Atlassian|Developer tools|Alerting and on-call scheduling|172b4d
pagerduty|PagerDuty|PagerDuty|Developer tools|On-call schedules, alerts and incident response|06ac38
pingdom|Pingdom|SolarWinds|Developer tools|Website uptime and speed checks|6b6b6b
prometheus|Prometheus|Prometheus project|Developer tools|Collect metrics and fire alerts|6b6b6b
rollbar|Rollbar|Rollbar|Developer tools|Catch and triage application errors|6b6b6b
rootly|Rootly|Rootly|Developer tools|Incident response and on-call management|6b6b6b
sentry|Sentry|Sentry|Developer tools|Tracks application errors and performance|6b6b6b
signoz|SigNoz|SigNoz|Developer tools|Open source application monitoring|6b6b6b
snyk|Snyk|Snyk|Developer tools|Finds security flaws in code and dependencies|6b6b6b
splunk-on-call|Splunk On-Call|Splunk|Developer tools|On-call rotations and incident paging|6b6b6b
squadcast|Squadcast|SolarWinds|Developer tools|On-call, alert routing and incidents|6b6b6b
statuscake|StatusCake|StatusCake|Developer tools|Uptime, page speed and certificate checks|6b6b6b
sumo-logic|Sumo Logic|Sumo Logic|Developer tools|Search logs and watch security events|6b6b6b
teamcity|TeamCity|JetBrains|Developer tools|Builds, tests and deploys software|6b6b6b
uptimerobot|UptimeRobot|UptimeRobot|Developer tools|Watch whether websites and services are up|6b6b6b
vercel|Vercel|Vercel|Developer tools|Builds and hosts web applications|000000
linode|Akamai Cloud (Linode)|Akamai|Cloud|Cloud servers, storage and Kubernetes hosting|6b6b6b
aws|Amazon Web Services|Amazon|Cloud|Cloud servers, storage, data and AI services|222233
azure-resource-manager|Azure Resource Manager|Microsoft|Cloud|Manage Azure subscriptions, groups and resources|33bbee
cloudflare|Cloudflare|Cloudflare|Cloud|DNS, web security and edge hosting|f38020
digitalocean|DigitalOcean|DigitalOcean|Cloud|Cloud servers, databases and app hosting|6b6b6b
exoscale|Exoscale|Exoscale|Cloud|European cloud servers and storage|6b6b6b
fly-io|Fly.io|Fly.io|Cloud|Run app machines close to users|6b6b6b
google-cloud|Google Cloud|Google|Cloud|Cloud servers, storage and data warehouse|4285f4
hetzner|Hetzner Cloud|Hetzner|Cloud|Cloud servers, networks and storage|6b6b6b
ibm-cloud|IBM Cloud|IBM|Cloud|Cloud resources, catalogue and accounts|6b6b6b
koyeb|Koyeb|Koyeb|Cloud|Deploy apps and services worldwide|6b6b6b
kubernetes|Kubernetes|Cloud Native Computing Foundation|Cloud|Run and scale containers in clusters|326ce5
azure|Microsoft Azure|Microsoft|Cloud|Cloud services|33bbee
oracle-cloud|Oracle Cloud Infrastructure|Oracle|Cloud|Cloud servers, databases and storage|6b6b6b
ovhcloud|OVHcloud|OVHcloud|Cloud|Hosting, servers, domains and telephony|6b6b6b
power-platform-admin|Power Platform admin|Microsoft|Cloud|Manage Power Platform resources in Azure|00aaee
render|Render|Render|Cloud|Host web services and databases|6b6b6b
vultr|Vultr|Vultr|Cloud|Cloud servers; only identity API published|6b6b6b
airbyte|Airbyte|Airbyte|Data|Copy data from apps into warehouses|6b6b6b
aiven|Aiven|Aiven|Data|Managed open source data services|6b6b6b
algolia|Algolia|Algolia|Data|Hosted search for websites and apps|6b6b6b
api-data-gov|api.data.gov|US General Services Administration|Data|US federal agency data|6b6b6b
azure-ai-search|Azure AI Search|Microsoft|Data|Index and search business content|6b6b6b
azure-monitor-data|Azure Monitor and Log Analytics data|Microsoft|Data|Query logs and metrics, send data|6b6b6b
google-bigquery|BigQuery|Google|Data|Data warehouse|669df6
clever|Clever|Clever|Data|Rosters and sign-in for schools|6b6b6b
clickhouse-cloud|ClickHouse Cloud|ClickHouse|Data|Managed column database for fast analytics|6b6b6b
clinicaltrials-gov|ClinicalTrials.gov|US National Library of Medicine|Data|Search clinical study records|6b6b6b
cms|CMS|Centers for Medicare and Medicaid Services|Data|Medicare claims and coverage data|6b6b6b
companies-house|Companies House|Companies House|Data|Look up UK company records|6b6b6b
confluent-cloud|Confluent Cloud|Confluent|Data|Managed Kafka for streaming data between systems|6b6b6b
databricks|Databricks|Databricks|Data|Data and models|ff3621
dbt-cloud|dbt Cloud|dbt Labs|Data|Transform warehouse data with scheduled SQL jobs|6b6b6b
dvla|DVLA|Driver and Vehicle Licensing Agency|Data|Check UK vehicles and drivers|6b6b6b
elasticsearch|Elasticsearch|Elastic|Data|Search and analyse documents and logs|6b6b6b
eu-ted|EU TED|Publications Office of the EU|Data|Search and publish EU tender notices|6b6b6b
fhir|FHIR|HL7|Data|Standard for exchanging health records|6b6b6b
google-maps|Google Maps Platform|Google|Data|Addresses, places, routes and environmental data|33aa55
hightouch|Hightouch|Hightouch|Data|Send warehouse data into business apps|6b6b6b
looker|Looker|Google|Data|Business reporting on a shared data model|6b6b6b
metabase|Metabase|Metabase|Data|Ask questions of databases and build dashboards|6b6b6b
microsoft-fabric|Microsoft Fabric|Microsoft|Data|Store, move and analyse company data|00aaee
mixpanel|Mixpanel|Mixpanel|Data|Analyse how people use a product|6b6b6b
mongodb-atlas|MongoDB Atlas|MongoDB|Data|Managed document database clusters in the cloud|6b6b6b
neo4j-aura|Neo4j Aura|Neo4j|Data|Managed graph database for connected data|6b6b6b
neon|Neon|Neon|Data|Serverless Postgres databases|6b6b6b
openfec|OpenFEC|US Federal Election Commission|Data|US campaign finance records|6b6b6b
oracle-health|Oracle Health Millennium|Oracle|Data|Hospital electronic health records|6b6b6b
pinecone|Pinecone|Pinecone|Data|Vector database for search by meaning|6b6b6b
postgresql|PostgreSQL|PostgreSQL|Data|Database|4169e1
posthog|PostHog|PostHog|Data|Product analytics, feature flags and session replay|6b6b6b
power-bi|Power BI|Microsoft|Data|Business reports and dashboards from data|eeaa11
prefect|Prefect Cloud|Prefect|Data|Schedule and monitor data pipelines|6b6b6b
qdrant|Qdrant|Qdrant|Data|Vector database for similarity search|6b6b6b
qlik|Qlik Cloud|Qlik|Data|Dashboards, data integration and automations|6b6b6b
segment|Segment|Twilio|Data|Customer events|52bd94
siemens-insights-hub|Siemens Insights Hub|Siemens|Data|Collect and analyse data from machines|6b6b6b
snowflake|Snowflake|Snowflake|Data|Cloud data warehouse for storing and querying|6b6b6b
supabase|Supabase|Supabase|Data|Hosted Postgres database with sign-in and storage|6b6b6b
tableau|Tableau|Salesforce|Data|Build and share dashboards from business data|6b6b6b
tfl|TfL|Transport for London|Data|London transport times and disruption|6b6b6b
thoughtspot|ThoughtSpot|ThoughtSpot|Data|Search and ask questions of business data|6b6b6b
uk-parliament|UK Parliament|UK Parliament|Data|Look up members of Parliament|6b6b6b
upstash|Upstash|Upstash|Data|Serverless Redis, queues and workflows|6b6b6b
us-census|US Census|US Census Bureau|Data|Population and economic statistics|6b6b6b
vies|VIES|European Commission|Data|Check EU VAT numbers|6b6b6b
weaviate|Weaviate|Weaviate|Data|Vector database for search and AI retrieval|6b6b6b
adobe-acrobat-sign|Adobe Acrobat Sign|Adobe|Signing and contracts|Send documents out for electronic signature|6b6b6b
concord|Concord|Concord|Signing and contracts|Draft, negotiate, sign and track contracts|6b6b6b
documenso|Documenso|Documenso|Signing and contracts|Open source electronic document signing|6b6b6b
docuseal|DocuSeal|DocuSeal|Signing and contracts|Build, fill and sign document forms|6b6b6b
docusign|DocuSign|DocuSign|Signing and contracts|Send, sign and manage agreements electronically|6b6b6b
dropbox-sign|Dropbox Sign|Dropbox|Signing and contracts|Request and collect electronic signatures|6b6b6b
ironclad|Ironclad|Ironclad|Signing and contracts|Run contract workflows and keep contract records|6b6b6b
pandadoc|PandaDoc|PandaDoc|Signing and contracts|Create, send and sign proposals and contracts|6b6b6b
proof|Proof (Notarize)|Proof|Signing and contracts|Get documents notarised and signed with identity checks|6b6b6b
signicat|Signicat|Signicat|Signing and contracts|Sign documents and verify people's identity|6b6b6b
signnow|SignNow|airSlate|Signing and contracts|Prepare, send and sign documents online|6b6b6b
signwell|SignWell|SignWell|Signing and contracts|Send documents and templates for signature|6b6b6b
yousign|Yousign|Youtrust|Signing and contracts|Collect electronic signatures and verify identities|6b6b6b
amadeus|Amadeus Self-Service|Amadeus|Travel and expenses|Search and book flights and hotels|6b6b6b
apaleo|apaleo|apaleo|Travel and expenses|Manage hotel bookings, rates and invoices|6b6b6b
booking-com|Booking.com|Booking.com|Travel and expenses|Book stays and manage listed properties|6b6b6b
cloudbeds|Cloudbeds|Cloudbeds|Travel and expenses|Run hotel reservations, guests and payments|6b6b6b
expedia-group|Expedia Group|Expedia Group|Travel and expenses|Search and book travel for partners|6b6b6b
expensify|Expensify|Expensify|Travel and expenses|Expenses|0185ff
navan|Navan|Navan|Travel and expenses|Travel booking|4a1fb8
oracle-opera|Oracle Hospitality OPERA Cloud|Oracle|Travel and expenses|Run hotel reservations, rooms and billing|6b6b6b
pleo|Pleo|Pleo|Travel and expenses|Company cards, expenses and bookkeeping export|ffbbff
ramp|Ramp|Ramp|Travel and expenses|Company cards, expenses and bill payments|eeff22
sage-expense|Sage Expense Management (Fyle)|Sage|Travel and expenses|Receipts, expense reports and card matching|00dd33
sap-concur|SAP Concur|SAP|Travel and expenses|Travel booking, expenses and invoices|0077ff
soldo|Soldo|Soldo|Travel and expenses|Prepaid company cards and expense control|220000
yokoy|Yokoy|Yokoy|Travel and expenses|Expenses, supplier invoices and company cards|6b6b6b
chatwoot|Chatwoot|Chatwoot|Support|Open source support inbox and live chat|1f93ff
crisp|Crisp|Crisp|Support|Website chat and shared support inbox|22bbff
dixa|Dixa|Dixa|Support|Customer service conversations across channels|6b6b6b
five9|Five9|Five9|Support|Contact centre campaigns, agents and dialling|6b6b6b
freshdesk|Freshdesk|Freshworks|Support|Customer support tickets|25c16f
front|Front|Front|Support|Answer customer email from a shared inbox|001133
genesys-cloud|Genesys Cloud|Genesys|Support|Contact centre calls, chats, routing and staff|ff4411
gorgias|Gorgias|Gorgias|Support|Support for online shops|161616
helpscout|Help Scout|Help Scout|Support|Shared inbox and help pages|1292ee
intercom|Intercom|Intercom|Support|Customer support chat, tickets and help articles|6afdef
kustomer|Kustomer|Kustomer|Support|Customer service records and conversations|6b6b6b
liveagent|LiveAgent|Quality Unit|Support|Help desk, live chat and call centre|6b6b6b
nice-cxone|NICE CXone|NICE|Support|Contact centre agents, skills, contacts and reports|6b6b6b
plain|Plain|Plain|Support|Support threads for business software customers|11dd77
talkdesk|Talkdesk|Talkdesk|Support|Contact centre calls, contacts, users and reports|5500bb
twilio-flex|Twilio Flex|Twilio|Support|Contact centre built from programmable parts|ff2244
zoho-desk|Zoho Desk|Zoho|Support|Help desk tickets, contacts and knowledge base|ffbb11
cvent|Cvent|Cvent|Other|Plan events, registrations and attendees|6b6b6b
drchrono|DrChrono|EverHealth|Other|Medical practice records and billing|6b6b6b
fedex|FedEx|FedEx|Other|Parcels|4d148c
google-classroom|Google Classroom|Google|Other|Run courses, coursework and grades|0f9d58
luma|Luma|Luma|Other|Host events and manage guests|6b6b6b
nhs-england|NHS England APIs|NHS England|Other|Referrals, messages and NHS services|6b6b6b
onshape|Onshape|PTC|Other|Design parts and assemblies in CAD|6b6b6b
openstreetmap|OpenStreetMap|OpenStreetMap|Other|Maps|7ebc6f
rentvine|Rentvine|Rentvine|Other|Manage rental properties, leases and payments|6b6b6b
spotify|Spotify|Spotify|Other|Manage playlists and look up music|6b6b6b
thinkific|Thinkific|Thinkific|Other|Sell and run online courses|6b6b6b
vimeo|Vimeo|Vimeo|Other|Host, organise and share business video|6b6b6b
wordpress|WordPress|Automattic|Other|Web pages|21759b
`.trim().split("\n").map((line) => { const [id, name, vendor, category, does, colour] = line.split("|") as [string, string, string, Category, string, string]; return { id, name, vendor, category, does, colour: "#" + colour }; });

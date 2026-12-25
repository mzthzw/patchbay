# Customer incident desk

For a company whose large customers write in when a service is down. The company, its customers and all people in it are made up.

Take a copy, have its two knowledge bases read, and run its tests. None of this needs a model or an account.

    patchbay new my-desk --from customer-incident-desk
    patchbay kb build customer-incident-desk-handbook
    patchbay kb build customer-incident-desk-contracts
    patchbay test my-desk

## What it does

- Takes the report from Zendesk, reads the contract in Salesforce and opens a record in Jira with every time limit in it.
- Asks PagerDuty to call the engineer, and the next one if nobody answers.
- Writes to the customer in their language, every half hour or sooner if the contract says so.
- Takes names, dates of birth and record numbers of patients out of all it passes on, and says that it did.
- Looks at Datadog before it says that a service is back.
- Closes the incident, publishes the timeline in Confluence and sends the reports a regulated customer needs.
- Works out the service credit when the month is over, books it in NetSuite and tells the customer.

These wait for a yes: a cause or a time given to the customer, a report for the regulator, a credit, and taking a credit back. Who gives it stands in `rules/policies/customer-incident-desk-policy.md`, and the rules made from it in `rules/customer-incident-desk.yaml`.

It goes by the record and not by what the model says it did. A message Zendesk cannot deliver counts as not told, and a person is asked to phone.

## What is proved

`patchbay check` finds nothing that stops it, and `patchbay test` plays its tests on made-up platforms with the model's part written down beforehand. Among them: a platform that is down or says no, a customer who was not reached, patients in the text and in the ticket's fields, a patient with the name of a product, a credit from the month's end to the message the customer gets, and people who do not answer or say no.

## What is not proved

- It has not run with a model. How well one follows the instructions, writes German or tells an outage from a question is not known.
- It has not run against a real account of any of the seven platforms.
- Patients are found by the ticket's fields, by the words around them and by how a name is written. A rare name with nothing beside it, an age, a telephone number or an address can get through. The model itself reads what Zendesk's event brings.
- Zendesk says whether it gave up on an address. It does not say whether anybody read the message.
- An outage that goes over the end of a month is credited for its first month only.
- Whether the incident lead is among those who follow an incident in PagerDuty is not looked at.
- If Jira cannot be written after a message has gone, the record does not have it, and a second try can send it again.

## Before you use it

Put your own addresses, groups, services and Zendesk field numbers in the settings, your own terms in the two knowledge bases, and your own policy in the rule book.

# Running a customer incident

Version 7, 2 March 2026. Owner: head of support.

## When it is one

A customer on Platinum or Gold says that a service is down, or so slow that they cannot work. We believe the customer. Clear monitors are not a reason to wait: in 2025 the customer saw it before our monitors did in 11 of 38 incidents.

A question, a wish, an invoice, or one person who cannot sign in is not an incident. It goes to normal support. If you cannot tell, ask one question ("Can anybody at your company use it just now?") and count it as an incident until they answer.

A customer on the Standard level is helped by normal support, in their queue, at high priority when they are down.

## The order

1. Read the ticket and the contract. This takes a minute. If Salesforce does not answer, go on without the contract: the strictest times count.
2. Look at the monitoring. If Datadog does not answer, go on without it and say so in the page.
3. Open the record.
4. Page the engineer.
5. Write the first reply. It never waits for the engineer.
6. Ask communications for a public notice after twenty minutes, or at once when a second customer reports the same.
7. Write every thirty minutes, or more often if the contract says so.
8. When the engineer says it is fixed, look at the monitoring, then mark it restored and tell the customer.

## When an engineer does not answer

| Minutes without an answer | What happens |
|---|---|
| 5 | The page goes to the second person on the rota |
| 10 | The page goes to the third person on the rota |
| 15 | The incident lead is called in |

The times run from each page, not from the report. An engineer who answers and says it is not theirs names the right service, and the page is moved there.

## Who hears about the restore time

| Share of the restore time that has gone | Who is told |
|---|---|
| 75 per cent | The incident lead |
| 100 per cent | The incident lead and the account owner |

## If it comes back

Within 24 hours it is the same incident and the same record. The customer is told within the half hour. After it has been closed, a new record is opened.

## Closing

An incident is closed when the customer confirms that all is well, or when it has held for 24 hours and they have not said otherwise. The timeline is published on the same day.

# How service credits are worked out

A credit is worked out for a calendar month, once the month is over, for one customer and one service.

1. Add up the minutes the service was down for that customer, from the moment they were down until it was back. Outages that overlap count once.
2. Leave out minutes outside the covered hours.
3. Leave out planned work that was announced at least five days before.
4. Divide by the covered minutes of the month. That gives the availability.
5. Look up the availability in the contract's bands. The deepest band it falls below counts.
6. The credit is that share of the monthly charge, and never more than the cap.

## An example

Platinum, May (31 days, 44,640 minutes), monthly charge 40,000 euros. Down from 08:30 to 12:45 on one day: 255 minutes. Availability 99.429%. That is below 99.5%, so 10 per cent: 4,000 euros.

## When Datadog says something else

If our record and Datadog's figure for the month are more than 0.1 of a point apart, find out why before anything is booked. The usual reason is that the customer was down and the monitors did not see it. The customer's account counts unless there is proof otherwise.

## Claims

A credit is given without the customer having to ask. If it was missed, they can claim it within the claim window of their contract, counted from the end of the month.

## Who agrees

By size, see the rule book: the support lead, a finance lead, the finance director, or the finance director and the managing director.

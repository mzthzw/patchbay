# Our services and who answers for them

| Service | Sold as | What customers use it for | Rota in PagerDuty | Often confused with |
|---|---|---|---|---|
| payments-api | Payments | Taking and sending payments | payments-api | sign-in, when every request is refused with 401 |
| sign-in | Sign-in | Signing in to everything we make | sign-in | payments-api, when only card payments fail |
| reporting | Martha | Dashboards and month-end files | reporting | file-transfer, when a file is late |
| file-transfer | Beacon | Files in and out over SFTP | file-transfer | reporting, when the file is there but empty |

Customers write the name it is sold as. Martha is also a person's first name: "Martha is down" is reporting, "Martha is in pain" is a patient.

Each monitor in Datadog carries the tag service: with the name in the first column. Each service has a rota of three people in PagerDuty under the same name.

Refused with 401 or 403 is nearly always sign-in. Slow for everybody and clear for sign-in is nearly always payments-api.

## Planned work

Planned work is announced at least five days ahead and is entered in Datadog as a downtime on the day it is announced. A downtime that an engineer sets during an incident to quieten the monitors is not planned work.

The desk calls people out through one way in, the PagerDuty event orchestration Customer incidents. It has one route for each service in the table, by the name of the service, and one named incident-leads that calls the incident leads. A service without a route calls nobody, so a new service gets its route before it gets its first customer.

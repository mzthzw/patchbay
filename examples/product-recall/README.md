# Recall desk

For a company that makes food and sells it to shops and from its own online shop. One batch is bad: who got it, tell them, take it back, report it. The company, its products, its suppliers and all people in it are made up.

Take a copy and run its tests. None of this needs a model or an account.

    patchbay new my-recalls --from product-recall
    patchbay test my-recalls

## What it does

- Opens the recall as a ticket in Zendesk, works out its class and starts the authority's clock.
- Finds in NetSuite every shop and customer who got the batch, and takes the product off sale in Shopify.
- Puts the notice in front of whoever has to agree, then tells the shops and after them the customers, by Gmail and by text.
- Finds which suppliers' lots went into the batch and which other batches had one of them, and shows these to quality in Teams.
- Writes down what each shop holds, has sold and has thrown away, goes after whoever does not answer, and rings them.
- Books returns, refunds customers, and prepares the authority's report. A person files it.
- Closes the recall only when nothing is left to do.

These wait for a yes: a notice, putting the product back on sale, moving stock into quarantine, a refund over 25 pounds, a return from a shop, and closing. A notice for class 1, or for a class 2 of more than 1,000 units, needs two directors. Each has a stand-in of their own, so one person cannot give both. Who agrees to what stands in `rules/policies/product-recall-policy.md`, and the rules made from it in `rules/product-recall.yaml`.

Taking the product off sale waits for nobody. Nor do the notices wait for the suppliers' lots to be found.

## What is proved

`patchbay check` finds nothing that stops it, and `patchbay test` plays its tests on made-up platforms with the model's part written down beforehand. Among them: a class 1 recall from the first call to everybody told, one director's yes where two are needed, a stand-in who tries to count twice, nobody answering, a mail service that fails half way, a message that orders the desk to stop, a supplier's lot that went into two other batches, an ingredient with no lot written down, and NetSuite down or with no record of what went in.

## What is not proved

- It has not run with a model. How well one reads a shop's answer or asks for what is missing is not known.
- It has not run against a real account of any of the six platforms.
- The grouped search in NetSuite for who got a batch has not been played, because the made-up NetSuite cannot group: only the slower way, shipment by shipment, has.
- What went in is read from NetSuite's builds and receipts. An account that makes its goods with work orders and completions, or keeps lots elsewhere, shows no build. The desk says so, and a person reads the production sheet.
- It looks one step back. An ingredient you made yourself is named as one that has to be traced by itself.
- When the production sheet was read by hand, nobody has looked for other batches with the same lots. The register says so.
- A lot in common does not show the cause, and the desk writes to no supplier.

## Before you use it

Put your own numbers, channel, library and addresses in the settings, your notices and product sheets in the two knowledge bases, and your own policy in the rule book. The times and the form of the authority are made up: put in those of your own.

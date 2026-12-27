# WhatsApp template for sending invoices from StagePay's number

"Send all on WhatsApp" (a whole class in one tap) goes out from StagePay's own
WhatsApp number through the Meta Cloud API. Meta only delivers a message the
business starts with an **approved template**. The reminders already use one
(`payment_reminder`). Invoices need their own, described here.

Until the template is approved and its name is set on Vercel as
`WHATSAPP_INVOICE_TEMPLATE`, the bulk-send button answers "isn't switched on
yet" and nothing is sent. Single invoices keep going out from the person's own
phone (wa.me) as before.

## The template to submit

In Meta Business Suite → WhatsApp Manager → Message templates → Create.

| Field | Value |
|---|---|
| Name | `invoice_ready` |
| Category | **Utility** |
| Language | English (`en`) |

**Body**

```
Hello from {{1}} 👋

Invoice {{2}} for {{3}} is ready ({{4}}). It is due {{5}}.

Tap the button below to view it and see how to pay. Thank you!
```

Sample values Meta asks for when submitting:

| Variable | Sample |
|---|---|
| {{1}} | Thuto Tuition Centre |
| {{2}} | INV-202611-034 |
| {{3}} | P1,100.00 |
| {{4}} | Student: Lesedi Phiri · November fees |
| {{5}} | 13 Dec 2026 |

**Button**: Call to action → *Visit website* → **Dynamic** URL

```
https://getstagepay.co/invoice/{{1}}
```

Sample for the button variable: any real public token, e.g. `3f9c1e2b7a4d4c0f9a1b2c3d4e5f6a7b`
(open any invoice → "View" link; the token is the last part of the URL).

The code sends `[senderName, invoiceNumber, amount, about, dueDate]` as the body
variables and the invoice's `public_token` as the button variable, in
`app/api/invoices/bulk-send/route.ts`. If the wording above is changed, keep
the five body variables and the one button variable in that order.

## Or submit it through the API

With the system-user token and the WhatsApp Business Account id (WhatsApp
Manager → the account's Settings page shows "WhatsApp Business Account ID"):

```bash
curl -X POST "https://graph.facebook.com/v23.0/<WABA_ID>/message_templates" \
  -H "Authorization: Bearer $WHATSAPP_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "invoice_ready",
    "category": "UTILITY",
    "language": "en",
    "components": [
      { "type": "BODY",
        "text": "Hello from {{1}} 👋\n\nInvoice {{2}} for {{3}} is ready ({{4}}). It is due {{5}}.\n\nTap the button below to view it and see how to pay. Thank you!",
        "example": { "body_text": [["Thuto Tuition Centre", "INV-202611-034", "P1,100.00", "Student: Lesedi Phiri · November fees", "13 Dec 2026"]] } },
      { "type": "BUTTONS", "buttons": [
        { "type": "URL", "text": "View invoice", "url": "https://getstagepay.co/invoice/{{1}}", "example": ["3f9c1e2b7a4d4c0f9a1b2c3d4e5f6a7b"] } ] }
    ]
  }'
```

Utility templates are usually approved within minutes, sometimes up to 24 hours.
Then on Vercel: `WHATSAPP_INVOICE_TEMPLATE=invoice_ready` (production) and redeploy.

## Templates in use (2026-12-10)

| Env var on Vercel | Template | What it sends |
|---|---|---|
| `WHATSAPP_INVOICE_TEMPLATE` | `invoice_notice` (Utility, approved) | Text, five values, "View invoice" button. Also the fallback. |
| `WHATSAPP_INVOICE_PDF_TEMPLATE` | `invoice_notice_pdf` (Utility, submitted 2026-12-10, id 2401801753992328) | The same, with the invoice PDF attached as a document header. |

`invoice_ready` (the first one) was approved as Marketing and is no longer used.

## The invoice PDF in the same message

`invoice_notice_pdf` has a **DOCUMENT header**, the same five body values and
the same dynamic button (`https://getstagepay.co/invoice/{{1}}`). Its body:

```
Hello, {{1}} has issued invoice {{2}} for {{3}} ({{4}}). Payment is due {{5}}.

The invoice is attached. Use the button below to view it online with the latest balance and payment details.
```

At send time the header carries the invoice's public PDF link,
`https://getstagepay.co/invoice/<public_token>/pdf`, named `<invoice number>.pdf`.
Meta fetches the file itself, so that route must stay public and quick.
The code is in `lib/invoice-whatsapp.ts`, used by the one-off send, the class send and the webhook.

- **Switching it on:** once Meta approves it, set
  `WHATSAPP_INVOICE_PDF_TEMPLATE=invoice_notice_pdf` on Vercel (production) and
  redeploy. Unset it to go back to text and button only.
- **Fallback, at once:** if Meta refuses the PDF version, for example because the template is not
  approved or a value was rejected, the invoice goes again straight away with
  `WHATSAPP_INVOICE_TEMPLATE`. Refusals about the number or the pace (131026,
  131056, rate limits, account problems) are not retried.
- **Fallback, later:** if Meta accepts the message but then reports it could not
  fetch or attach the PDF (131052, 131053), the webhook claims the
  `invoice_sends` row and sends the invoice again without the PDF, once. A paid or
  cancelled invoice is not resent.
- **Sample file for review:** Meta needs a sample PDF, uploaded through the
  Resumable Upload API on app 1467757111874663. The handle goes in
  `example.header_handle`.

## Limits to know about

- **Daily new recipients.** Meta caps how many *different* numbers a business
  number may start conversations with in a rolling 24 hours. StagePay's number
  is on the starting tier: **250**. The cap rises to 1,000 / 10,000 / 100,000 as
  the number sends well and the business is verified (Meta Business
  Verification in Business Settings → Security Centre). The app enforces the
  cap from `WHATSAPP_DAILY_RECIPIENTS` (default 250) and keeps
  `WHATSAPP_RESERVED_FOR_REMINDERS` (default 25) of it for the night's
  reminders. Numbers reached in the last 24 hours do not count again. When the
  tier changes, change the env var.
- **Cost.** Each message opens a utility conversation that Meta bills StagePay
  for (cents per message; it varies by country). That is why the feature comes
  with the Business plan (`BULK_SEND_PLANS` in `lib/plans.ts`).
- **Quality rating.** Many blocks or reports lower the number's rating and can
  cut the tier. Parents should expect the message: schools should tell them
  invoices come from StagePay on WhatsApp.
- **Delivery reports** arrive later through the webhook (`/api/whatsapp/webhook`)
  and update `invoice_sends`, which the invoice's timeline shows as
  "Sent on WhatsApp · Delivered / Read" or "WhatsApp could not deliver it".

## Receipts from StagePay's number

Submitted 2026-12-27 to WABA 1659697292613782, both **Utility**, language `en`,
with the same dynamic button (`View receipt` → `https://getstagepay.co/invoice/{{1}}`):

| Env var | Template | Notes |
|---|---|---|
| `WHATSAPP_RECEIPT_PDF_TEMPLATE` | `payment_receipt_pdf` (id 1876483909939330) | DOCUMENT header: the paid PDF, named `Receipt <number>.pdf`. |
| `WHATSAPP_RECEIPT_TEMPLATE` | `payment_receipt` (id 1136612499412122) | Text and button; the fallback, and the switch. |

Body (the PDF version says "Your receipt is attached…"):

```
Hello, {{1}} has received your payment of {{2}} for invoice {{3}} ({{4}}). Thank you.
```

`{{4}}` is "paid 30 Oct 2026 by Cash" from the last payment's date and note
(`receiptMessage` in `lib/invoice-whatsapp.ts`). The sample PDF uploaded for
review was the test account's made-up invoice INV-202610-001.

**Switching it on:** once Meta approves them, set both env vars on Vercel
(production) and redeploy. Until `WHATSAPP_RECEIPT_TEMPLATE` is set, the invoice
page offers StagePay's number only for unpaid invoices and receipts go from the
person's own WhatsApp; the send route answers 503 for a paid invoice.

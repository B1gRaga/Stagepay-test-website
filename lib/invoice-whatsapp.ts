// Invoice messages from StagePay's own WhatsApp number, shared by the one-off
// send, the class send and the delivery webhook.
//
// Two approved Meta templates take the same five body values and the same
// "View invoice" button:
//   WHATSAPP_INVOICE_PDF_TEMPLATE  also carries the invoice PDF as a document
//                                  header (optional; e.g. invoice_notice_pdf)
//   WHATSAPP_INVOICE_TEMPLATE      the text-and-button template (invoice_notice)
//
// With the PDF template set, a send tries it first. Meta fetches the PDF from
// the invoice's public link (/invoice/<token>/pdf) at send time. If Meta refuses
// the send outright, it goes again straight away without the PDF. If Meta
// accepts it but later reports it could not fetch the file, the webhook resends
// without the PDF (see resendWithoutPdf). Either way the client still gets the
// invoice.

import { sendWhatsApp, type WhatsAppTemplate } from '@/lib/whatsapp'
import { balanceDue } from '@/lib/payments'
import { dayMonthYear } from '@/lib/format-date'
import { billedForLabel } from '@/lib/billed-for'
import { logError } from '@/lib/logger'

export type InvoiceForMessage = {
  invoice_number: string
  total: number
  currency: string | null
  due_date: string | null
  public_token: string | null
  billed_for?: string | null
  project?: string | null
  invoice_payments?: { amount: number }[] | null
}

export type SenderForMessage = { firm_name?: string | null; name?: string | null; business_type?: string | null }

export function appBaseUrl() {
  return (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')
}

export function senderNameOf(profile: SenderForMessage | null | undefined) {
  return profile?.firm_name || profile?.name || 'Your service provider'
}

/** The five body values ({{1}}..{{5}}) and a free-form fallback text. */
export function invoiceMessage(inv: InvoiceForMessage, profile: SenderForMessage | null | undefined) {
  const senderName = senderNameOf(profile)
  const sym    = inv.currency || 'P'
  const amount = `${sym}${balanceDue(inv.total, inv.invoice_payments ?? []).toLocaleString('en', { minimumFractionDigits: 2 })}`
  const due    = inv.due_date ? dayMonthYear(inv.due_date) : 'on receipt'
  const forLabel = billedForLabel(profile?.business_type)
  const about  = [inv.billed_for ? `${forLabel}: ${inv.billed_for}` : '', inv.project || ''].filter(Boolean).join(' · ') || 'see the invoice for details'
  const appUrl = appBaseUrl()
  const link   = appUrl && inv.public_token ? `${appUrl}/invoice/${inv.public_token}` : appUrl
  return {
    params: [senderName, inv.invoice_number, amount, about, due],
    text: `Hello from ${senderName} 👋\n\nInvoice ${inv.invoice_number} for ${amount} is ready (${about}). It is due ${due}.\n\nView it here: ${link}\n\nThank you!`,
  }
}

/** Meta's error code from a thrown send error, e.g. "(#131026) ..." → 131026. */
function errorCode(err: unknown): number | null {
  const msg = err instanceof Error ? err.message : String(err)
  const code = Number(msg.match(/\(#?(\d{3,6})\)/)?.[1])
  return Number.isFinite(code) && code > 0 ? code : null
}

// Refusals that sending again without the PDF can't fix: the number, the pace,
// or StagePay's account. Anything else (a bad header, the PDF template not
// approved yet, a parameter Meta didn't like) is worth one more try without it.
const NO_FALLBACK = new Set([131026, 131056, 130429, 131048, 131049, 80007, 131031, 131042, 131045, 131005, 190])

/** Meta could not download or attach the media (reported by the webhook). */
export const MEDIA_FAILURE_CODES = new Set([131052, 131053])

export type InvoiceSendResult = { messageId: string | null; withPdf: boolean }

/**
 * Sends an invoice on WhatsApp with the PDF attached when the PDF template is
 * set, otherwise (or if Meta refuses the PDF version) with the plain template.
 * Throws only if the plain send fails too, or if there is no template at all.
 */
export async function sendInvoiceMessage(
  phone: string,
  inv: { invoice_number: string; public_token: string | null },
  message: { params: string[]; text: string },
  opts: { withoutPdf?: boolean } = {},
): Promise<InvoiceSendResult> {
  return sendWithPdfFallback(phone, inv, message, {
    plainName: process.env.WHATSAPP_INVOICE_TEMPLATE || '',
    pdfName:   process.env.WHATSAPP_INVOICE_PDF_TEMPLATE || '',
    envName:   'WHATSAPP_INVOICE_TEMPLATE',
    withoutPdf: opts.withoutPdf,
  })
}

// ── Receipts ────────────────────────────────────────────────────────────────
// A paid invoice's receipt from StagePay's number. Two approved templates take
// four body values (who, amount, invoice number, "paid 30 Oct 2026 by Cash")
// and a "View receipt" button to the public page, like invoices:
//   WHATSAPP_RECEIPT_PDF_TEMPLATE  with the receipt PDF (payment_receipt_pdf)
//   WHATSAPP_RECEIPT_TEMPLATE      text and button (payment_receipt)
// Without WHATSAPP_RECEIPT_TEMPLATE, receipts go from the person's own WhatsApp.

export function receiptsConfigured() {
  return !!process.env.WHATSAPP_RECEIPT_TEMPLATE
}

export type ReceiptForMessage = {
  invoice_number: string
  total: number
  currency: string | null
  public_token: string | null
  invoice_payments?: { amount: number; paid_on?: string | null; note?: string | null }[] | null
}

/** The four body values ({{1}}..{{4}}) and a free-form fallback text. */
export function receiptMessage(inv: ReceiptForMessage, profile: SenderForMessage | null | undefined) {
  const senderName = senderNameOf(profile)
  const amount = `${inv.currency || 'P'}${Number(inv.total).toLocaleString('en', { minimumFractionDigits: 2 })}`
  const last = [...(inv.invoice_payments ?? [])].filter(p => p.paid_on).sort((a, b) => String(a.paid_on).localeCompare(String(b.paid_on))).pop()
  const when = last?.paid_on ? `paid ${dayMonthYear(last.paid_on)}` : 'paid in full'
  const how = last?.note?.trim() ? ` by ${last.note.trim()}` : ''
  const appUrl = appBaseUrl()
  const link = appUrl && inv.public_token ? `${appUrl}/invoice/${inv.public_token}` : appUrl
  return {
    params: [senderName, amount, inv.invoice_number, `${when}${how}`.slice(0, 60)],
    text: `Hello, ${senderName} has received your payment of ${amount} for invoice ${inv.invoice_number} (${when}${how}). Thank you.\n\nYour receipt: ${link}`,
  }
}

export async function sendReceiptMessage(
  phone: string,
  inv: { invoice_number: string; public_token: string | null },
  message: { params: string[]; text: string },
): Promise<InvoiceSendResult> {
  return sendWithPdfFallback(phone, inv, message, {
    plainName: process.env.WHATSAPP_RECEIPT_TEMPLATE || '',
    pdfName:   process.env.WHATSAPP_RECEIPT_PDF_TEMPLATE || '',
    envName:   'WHATSAPP_RECEIPT_TEMPLATE',
    receipt:   true,
  })
}

async function sendWithPdfFallback(
  phone: string,
  inv: { invoice_number: string; public_token: string | null },
  message: { params: string[]; text: string },
  t: { plainName: string; pdfName: string; envName: string; withoutPdf?: boolean; receipt?: boolean },
): Promise<InvoiceSendResult> {
  const { plainName, pdfName } = t
  const appUrl    = appBaseUrl()
  const buttonParams = inv.public_token ? [inv.public_token] : undefined

  if (pdfName && inv.public_token && appUrl && !t.withoutPdf) {
    const template: WhatsAppTemplate = {
      name: pdfName, params: message.params, buttonParams,
      document: { link: `${appUrl}/invoice/${inv.public_token}/pdf`, filename: `${t.receipt ? 'Receipt ' : ''}${inv.invoice_number || 'invoice'}.pdf` },
    }
    try {
      const res = await sendWhatsApp(phone, { text: message.text, template })
      return { messageId: res?.messages?.[0]?.id ?? null, withPdf: true }
    } catch (err) {
      const code = errorCode(err)
      if (!plainName || (code !== null && NO_FALLBACK.has(code))) throw err
      logError('whatsapp.invoice_pdf_fallback', err, { code, invoiceNumber: inv.invoice_number })
    }
  }

  if (!plainName) throw new Error(`${t.envName} is not set`)
  const res = await sendWhatsApp(phone, { text: message.text, template: { name: plainName, params: message.params, buttonParams } })
  return { messageId: res?.messages?.[0]?.id ?? null, withPdf: false }
}


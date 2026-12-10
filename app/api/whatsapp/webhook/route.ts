import { NextRequest, NextResponse } from 'next/server'
import { log, logError } from '@/lib/logger'
import { signatureValid } from '@/lib/whatsapp-webhook'
import { createServiceClient } from '@/lib/supabase/server'
import type { SendStatus } from '@/lib/supabase/types'
import { MEDIA_FAILURE_CODES, invoiceMessage, sendInvoiceMessage } from '@/lib/invoice-whatsapp'

// Meta calls this URL with delivery reports for the WhatsApp messages we send
// (sent, delivered, read, failed) and with messages people send to our number.
// We record outcomes: a failed reminder goes to Sentry with Meta's reason, and
// an invoice StagePay sent itself (a class sent in one tap) gets its
// invoice_sends row moved to delivered / read / failed, so the invoice's
// timeline can say so. Message text and full phone numbers are never logged.
// If Meta could not fetch the PDF of an invoice sent with the PDF template, the
// invoice goes again without the PDF, so the client still gets it.

// Reports can arrive out of order (read before delivered); never move backwards.
const RANK: Record<string, number> = { queued: 0, sent: 1, delivered: 2, read: 3, failed: 4 }

async function recordDelivery(s: Status) {
  if (!s.id || !s.status || !(s.status in RANK) || s.status === 'sent') return
  try {
    const sb = createServiceClient()
    const { data: row } = await sb.from('invoice_sends').select('id, status').eq('provider_message_id', s.id).maybeSingle()
    if (!row || RANK[row.status] >= RANK[s.status]) return
    const e = s.errors?.[0]
    await sb.from('invoice_sends').update({
      status: s.status as SendStatus,
      error: s.status === 'failed' ? `${e?.code ?? ''} ${e?.title ?? e?.message ?? 'failed'}`.trim().slice(0, 500) : null,
      updated_at: new Date().toISOString(),
    }).eq('id', row.id)
  } catch (err) {
    logError('whatsapp.delivery_record_failed', err, { messageId: s.id })
  }
}

// Meta accepted an invoice with the PDF attached, then couldn't fetch or attach
// the file. Send it again with the plain template. Returns true when it handled
// the report. The row is claimed first (its message id cleared), so a report
// Meta delivers twice can't send the invoice twice.
async function resendWithoutPdf(s: Status): Promise<boolean> {
  const code = s.errors?.[0]?.code
  if (s.status !== 'failed' || !s.id || !code || !MEDIA_FAILURE_CODES.has(code)) return false
  const sb = createServiceClient()
  const now = () => new Date().toISOString()
  const { data: claimed } = await sb.from('invoice_sends')
    .update({ provider_message_id: null, updated_at: now() })
    .eq('provider_message_id', s.id).neq('status', 'failed')
    .select('id, invoice_id, recipient').maybeSingle()
  if (!claimed) return false

  try {
    const { data: inv } = await sb.from('invoices')
      .select('user_id, status, invoice_number, total, currency, due_date, public_token, billed_for, project, invoice_payments(amount)')
      .eq('id', claimed.invoice_id).single()
    if (!inv || inv.status === 'paid' || inv.status === 'cancelled') {
      await sb.from('invoice_sends').update({ status: 'failed', error: `${code} PDF could not be attached; not resent (invoice ${inv?.status ?? 'missing'})`, updated_at: now() }).eq('id', claimed.id)
      return true
    }
    const { data: profile } = await sb.from('profiles').select('firm_name, name, business_type').eq('id', inv.user_id).single()
    const { messageId } = await sendInvoiceMessage(claimed.recipient, inv, invoiceMessage(inv, profile), { withoutPdf: true })
    await sb.from('invoice_sends').update({ status: 'sent', provider_message_id: messageId, error: null, updated_at: now() }).eq('id', claimed.id)
    log('whatsapp.invoice_resent_without_pdf', { invoiceId: claimed.invoice_id, code })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    await sb.from('invoice_sends').update({ status: 'failed', error: `${code} PDF could not be attached; resend failed: ${msg}`.slice(0, 500), updated_at: now() }).eq('id', claimed.id)
    logError('whatsapp.invoice_resend_failed', err, { invoiceId: claimed.invoice_id, code })
  }
  return true
}

// Meta checks the URL once when it's saved in the app dashboard.
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const expected = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN
  if (expected && p.get('hub.mode') === 'subscribe' && p.get('hub.verify_token') === expected) {
    return new NextResponse(p.get('hub.challenge') ?? '', { status: 200 })
  }
  return new NextResponse('Forbidden', { status: 403 })
}

const lastDigits = (n: unknown) => (typeof n === 'string' ? `…${n.slice(-3)}` : undefined)

type MetaError = { code?: number; title?: string; message?: string; error_data?: { details?: string } }
type Status = { id?: string; status?: string; recipient_id?: string; errors?: MetaError[]; pricing?: { category?: string } }

export async function POST(req: NextRequest) {
  const secret = process.env.WHATSAPP_APP_SECRET
  if (!secret) return new NextResponse('Not configured', { status: 503 })

  const raw = await req.text()
  if (!signatureValid(raw, req.headers.get('x-hub-signature-256'), secret)) {
    return new NextResponse('Bad signature', { status: 401 })
  }

  let body: { entry?: { changes?: { field?: string; value?: { statuses?: Status[]; messages?: { type?: string }[] } }[] }[] }
  try { body = JSON.parse(raw) } catch { return new NextResponse('Bad JSON', { status: 400 }) }

  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value ?? {}

      for (const s of value.statuses ?? []) {
        const base = { messageId: s.id, to: lastDigits(s.recipient_id), category: s.pricing?.category }
        if (s.status === 'failed') {
          const e = s.errors?.[0] ?? {}
          logError('whatsapp.delivery_failed', new Error(`WhatsApp ${e.code ?? '?'}: ${e.title ?? e.message ?? 'failed'}`), {
            ...base, code: e.code, title: e.title, details: e.error_data?.details,
          })
        } else {
          log('whatsapp.status', { ...base, status: s.status })
        }
        if (await resendWithoutPdf(s)) continue
        await recordDelivery(s)
      }

      for (const m of value.messages ?? []) {
        log('whatsapp.incoming', { type: m.type })
      }
    }
  }

  // Always 200 once the signature checks out, or Meta keeps retrying.
  return NextResponse.json({ ok: true })
}

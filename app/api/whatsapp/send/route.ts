import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext, createServiceClient } from '@/lib/supabase/server'
import { resolveAccount, accountProfileClient } from '@/lib/account'
import { checkRateLimit as rateLimit } from '@/lib/rate-limit'
import { sendWhatsApp, isWhatsAppConfigured, barePhone as toBarePhone } from '@/lib/whatsapp'
import { sendInvoiceMessage, invoiceMessage, sendReceiptMessage, receiptMessage, receiptsConfigured } from '@/lib/invoice-whatsapp'
import { scheduleRemindersOnSend } from '@/lib/reminder-schedule'
import { logError } from '@/lib/logger'
import { dayMonthYear } from '@/lib/format-date'
import { isBusinessVerified, VERIFY_NEEDED_MSG } from '@/lib/verification'
import { canSendFromStagePay } from '@/lib/plans'

export const runtime = 'nodejs'

const MAX_PDF_BYTES = 10 * 1024 * 1024 // 10 MB

export async function POST(req: NextRequest) {
  const { supabase: _supabase, user } = await getAuthContext(req)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const supabase = _supabase 
  const account = await resolveAccount(supabase, user.id)
  if (!(await rateLimit(account.userId, 10, 60_000))) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }

  let invoice_id: string, to_phone: string, pdf_base64: string | undefined
  let invoice_number: string | undefined, client_name: string | undefined
  let total_amount: number | undefined, currency: string | undefined, due_date: string | undefined
  let custom_body: string | undefined
  try {
    const body = await req.json()
    invoice_id     = body.invoice_id
    to_phone       = body.to_phone
    pdf_base64     = body.pdf_base64
    invoice_number = body.invoice_number
    client_name    = body.client_name
    total_amount   = body.total_amount
    currency       = body.currency
    due_date       = body.due_date
    custom_body    = typeof body.custom_body === 'string' ? body.custom_body.slice(0, 4000) : undefined
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  if (!invoice_id || !to_phone) {
    return NextResponse.json({ error: 'invoice_id and to_phone are required' }, { status: 400 })
  }
  const barePhone = to_phone.replace(/^whatsapp:/, '').replace(/\D/g, '')
  if (barePhone.length < 7) {
    return NextResponse.json({ error: 'Invalid phone number' }, { status: 400 })
  }

  // Fetch the full invoice from the DB — never use client-supplied values
  // for message content (invoice_number, total, etc.) as they are
  // attacker-controlled and bypass the ownership check.
  const { data: invoice } = await supabase
    .from('invoices')
    .select('id, status, invoice_number, client_name, total, currency, due_date, public_token, billed_for, project, invoice_payments(amount, paid_on, note)')
    .eq('id', invoice_id)
    .eq('user_id', account.accountId)
    .single()

  if (!invoice) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 })
  if (invoice.status === 'cancelled') return NextResponse.json({ error: 'This invoice was cancelled.' }, { status: 400 })
  // A paid invoice goes as a receipt, which needs its own approved template.
  const receipt = invoice.status === 'paid' && !custom_body
  if (receipt && !receiptsConfigured()) {
    return NextResponse.json({ error: 'Receipts can’t go from StagePay’s number yet. Send it from your own WhatsApp.' }, { status: 503 })
  }

  const { data: profile } = await (await accountProfileClient(account))
    .from('profiles')
    .select('firm_name, name, plan, business_type')
    .eq('id', account.accountId)
    .single()

  if (!isWhatsAppConfigured()) {
    return NextResponse.json({ error: 'WhatsApp not configured' }, { status: 503 })
  }

  if (!canSendFromStagePay(profile?.plan)) {
    return NextResponse.json({ error: 'Sending from StagePay’s WhatsApp number comes with the Pro and Business plans. You can still send from your own WhatsApp.', upgrade: true }, { status: 403 })
  }

  // StagePay's number speaks for the business: only a verified one may use it (053).
  if (!(await isBusinessVerified(account.accountId))) {
    return NextResponse.json({ error: VERIFY_NEEDED_MSG, verify: true }, { status: 403 })
  }

  const senderName = profile?.firm_name || profile?.name || 'Your service provider'

  // Upload PDF to Supabase Storage so Meta can fetch it as a document link
  let pdfUrl: string | undefined
  if (pdf_base64) {
    try {
      const serviceClient = createServiceClient()
      const pdfBuffer = Buffer.from(pdf_base64, 'base64')
      if (pdfBuffer.length > MAX_PDF_BYTES) {
        return NextResponse.json({ error: 'PDF exceeds 10 MB limit' }, { status: 400 })
      }
      // Storage key is always server-generated — never derived from the
      // client-supplied filename, so there's no attacker-controlled input
      // anywhere near the storage path.
      const storagePath = `${account.accountId}/${invoice_id}_${Date.now()}.pdf`

      const { error: uploadErr } = await serviceClient.storage
        .from('invoice-pdfs')
        .upload(storagePath, pdfBuffer, { contentType: 'application/pdf', upsert: true })

      if (uploadErr) throw uploadErr

      const { data: urlData } = serviceClient.storage
        .from('invoice-pdfs')
        .getPublicUrl(storagePath)

      pdfUrl = urlData.publicUrl
    } catch (uploadError: any) {
      console.error('PDF upload failed:', uploadError)
      return NextResponse.json({ error: 'Failed to upload PDF: ' + uploadError.message }, { status: 500 })
    }
  }

  // Use DB values for message content — ignore client-supplied fields
  const dbInvoiceNumber = invoice.invoice_number || ''
  const dbTotal         = invoice.total
  const dbCurrency      = invoice.currency || 'P'
  const dbDueDate       = dayMonthYear(invoice.due_date)

  const amountFormatted = dbTotal != null
    ? `${dbCurrency}${Number(dbTotal).toLocaleString('en', { minimumFractionDigits: 2 })}`
    : ''

  const appUrl      = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')
  const invoiceLink = appUrl && invoice.public_token ? `${appUrl}/invoice/${invoice.public_token}` : ''

  try {
    const body = custom_body || [
      `Hello from ${senderName} 👋`,
      ``,
      pdfUrl ? `Please find your invoice attached.` : `Here is your invoice.`,
      dbInvoiceNumber ? `📄 Invoice: ${dbInvoiceNumber}` : '',
      amountFormatted ? `💰 Amount:  ${amountFormatted}` : '',
      dbDueDate       ? `📅 Due:     ${dbDueDate}` : '',
      invoiceLink     ? `🔗 View:    ${invoiceLink}` : '',
      ``,
      `Thank you for your business!`,
    ].filter(Boolean).join('\n')

    // Business-initiated invoice sends need an approved template to deliver
    // outside the 24h window. Custom bodies (paid receipts, composed
    // messages) can't fit a template, so they go as free-form text.
    // With WHATSAPP_INVOICE_PDF_TEMPLATE set, the invoice PDF goes in the same
    // message, falling back to the plain template (lib/invoice-whatsapp.ts).
    const templateName = process.env.WHATSAPP_INVOICE_TEMPLATE
    if (receipt) {
      const { params, text } = receiptMessage(invoice, profile)
      const { messageId } = await sendReceiptMessage(barePhone, invoice, { params, text })
      const { error: sendRowErr } = await createServiceClient().from('invoice_sends').insert({
        invoice_id, user_id: account.accountId, channel: 'whatsapp', recipient: toBarePhone(to_phone),
        status: 'sent', provider_message_id: messageId, created_by: account.userId,
      })
      if (sendRowErr) logError('whatsapp.send_record_failed', new Error(sendRowErr.message), { invoiceId: invoice_id })
    } else if (templateName && !custom_body) {
      // Same five values as a class send: who, number, what's owed, what it's for, when.
      const { params, text } = invoiceMessage(invoice, profile)
      const { messageId } = await sendInvoiceMessage(barePhone, invoice, { params, text })
      // Recorded like a class send, so the webhook can mark it delivered / read
      // / failed, and resend it without the PDF if Meta couldn't attach it.
      const { error: sendRowErr } = await createServiceClient().from('invoice_sends').insert({
        invoice_id, user_id: account.accountId, channel: 'whatsapp', recipient: toBarePhone(to_phone),
        status: 'sent', provider_message_id: messageId, created_by: account.userId,
      })
      if (sendRowErr) logError('whatsapp.send_record_failed', new Error(sendRowErr.message), { invoiceId: invoice_id })
    } else {
      await sendWhatsApp(barePhone, { text: body, documentUrl: pdfUrl })
    }

    // Record the send on the invoice: the first send dates it, says it went
    // from StagePay's number, and starts the reminders, as every other send does.
    if (invoice.status === 'draft') {
      const { error: statusErr } = await supabase
        .from('invoices')
        .update({ status: 'sent', sent_at: new Date().toISOString(), sent_via: 'whatsapp' })
        .eq('id', invoice_id)
        .eq('status', 'draft')
      if (statusErr) console.error('[WhatsApp] invoice status update failed:', statusErr.message)
      else await scheduleRemindersOnSend(account.accountId, invoice_id, account.userId)
    }

    return NextResponse.json({ success: true })
  } catch(err: any) {
    const msg = err?.message || 'Failed to send WhatsApp message'
    console.error('[WhatsApp] send error:', msg)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

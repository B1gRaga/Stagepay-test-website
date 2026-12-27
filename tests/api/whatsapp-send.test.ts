import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

// One invoice sent from StagePay's WhatsApp number: the PDF goes in the same
// message when the PDF template is set, and the send is recorded so the
// delivery webhook can follow it.

const mockSend = vi.fn()
const mockSchedule = vi.fn().mockResolvedValue(2)
vi.mock('@/lib/reminder-schedule', () => ({ scheduleRemindersOnSend: (...a: unknown[]) => mockSchedule(...a) }))
const sendsInserted: Record<string, unknown>[] = []
const invoiceUpdates: Record<string, unknown>[] = []

vi.mock('@/lib/whatsapp', async (orig) => ({
  ...(await orig<typeof import('@/lib/whatsapp')>()),
  isWhatsAppConfigured: () => true,
  sendWhatsApp: (...a: unknown[]) => mockSend(...a),
}))
vi.mock('@/lib/logger', () => ({ log: vi.fn(), logError: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: async () => true }))
vi.mock('@/lib/verification', async (orig) => ({
  ...(await orig<typeof import('@/lib/verification')>()),
  isBusinessVerified: async () => true,
}))
vi.mock('@/lib/account', () => ({
  resolveAccount: async () => ({ userId: 'user-1', accountId: 'acct-1', role: 'owner' }),
  accountProfileClient: async () => ({
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { firm_name: 'Thuto Tuition Centre', name: 'Neo', plan: 'pro', business_type: 'tuition_centre' } }) }) }) }),
  }),
}))

let invoice: Record<string, unknown>
const baseInvoice = { id: 'inv-1', status: 'draft', invoice_number: 'INV-202612-042', client_name: 'Owner', total: 1, currency: 'P', due_date: '2026-12-17', public_token: 'tok42', billed_for: 'Lesedi', project: 'December fees', invoice_payments: [] }
const userClient = {
  from: () => ({
    select: () => ({ eq: () => ({ eq: () => ({ single: async () => ({ data: invoice }) }) }) }),
    update: (row: Record<string, unknown>) => {
      invoiceUpdates.push(row)
      const chain: Record<string, unknown> = {}
      chain.eq = () => chain
      chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(ok)
      return chain
    },
  }),
}
vi.mock('@/lib/supabase/server', () => ({
  getAuthContext: async () => ({ supabase: userClient, user: { id: 'user-1' } }),
  createServiceClient: () => ({
    from: () => ({ insert: async (row: Record<string, unknown>) => { sendsInserted.push(row); return { error: null } } }),
  }),
}))

import { POST } from '@/app/api/whatsapp/send/route'

const post = (body: Record<string, unknown>) => new NextRequest('https://getstagepay.co/api/whatsapp/send', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
})

describe('POST /api/whatsapp/send', () => {
  beforeEach(() => {
    mockSend.mockReset().mockResolvedValue({ messages: [{ id: 'wamid.42' }] })
    sendsInserted.length = 0; invoiceUpdates.length = 0
    mockSchedule.mockClear()
    invoice = { ...baseInvoice }
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://getstagepay.co')
    vi.stubEnv('WHATSAPP_INVOICE_TEMPLATE', 'invoice_notice')
    vi.stubEnv('WHATSAPP_INVOICE_PDF_TEMPLATE', 'invoice_notice_pdf')
  })

  it('sends the invoice with its PDF and records the send for the webhook', async () => {
    const res = await POST(post({ invoice_id: 'inv-1', to_phone: '75 406 331' }))
    expect(res.status).toBe(200)
    expect(mockSend.mock.calls[0][1].template).toMatchObject({
      name: 'invoice_notice_pdf', buttonParams: ['tok42'],
      document: { link: 'https://getstagepay.co/invoice/tok42/pdf', filename: 'INV-202612-042.pdf' },
    })
    expect(sendsInserted[0]).toMatchObject({
      invoice_id: 'inv-1', user_id: 'acct-1', channel: 'whatsapp', recipient: '26775406331',
      status: 'sent', provider_message_id: 'wamid.42', created_by: 'user-1',
    })
    // The first send dates the invoice, says it went from StagePay's number, and starts reminders.
    expect(invoiceUpdates[0]).toMatchObject({ status: 'sent', sent_via: 'whatsapp' })
    expect(typeof invoiceUpdates[0].sent_at).toBe('string')
    expect(mockSchedule).toHaveBeenCalledWith('acct-1', 'inv-1', 'user-1')
    // Same five values as a class send, including what it is for.
    expect(mockSend.mock.calls[0][1].template.params).toEqual(['Thuto Tuition Centre', 'INV-202612-042', 'P1.00', 'Student: Lesedi · December fees', '17 Dec 2026'])
  })

  it('sending again leaves the invoice and its reminders alone', async () => {
    invoice.status = 'sent'
    await POST(post({ invoice_id: 'inv-1', to_phone: '75406331' }))
    expect(mockSend).toHaveBeenCalledOnce()
    expect(invoiceUpdates).toHaveLength(0)
    expect(mockSchedule).not.toHaveBeenCalled()
  })

  it('sends a paid invoice as a receipt with the receipt template and PDF, without touching its status', async () => {
    vi.stubEnv('WHATSAPP_RECEIPT_TEMPLATE', 'payment_receipt')
    vi.stubEnv('WHATSAPP_RECEIPT_PDF_TEMPLATE', 'payment_receipt_pdf')
    invoice.status = 'paid'
    invoice.total = 855
    invoice.invoice_payments = [{ amount: 855, paid_on: '2026-10-30', note: 'Cash' }]
    const res = await POST(post({ invoice_id: 'inv-1', to_phone: '75406331' }))
    expect(res.status).toBe(200)
    expect(mockSend.mock.calls[0][1].template).toMatchObject({
      name: 'payment_receipt_pdf', buttonParams: ['tok42'],
      params: ['Thuto Tuition Centre', 'P855.00', 'INV-202612-042', 'paid 30 Oct 2026 by Cash'],
      document: { link: 'https://getstagepay.co/invoice/tok42/pdf', filename: 'Receipt INV-202612-042.pdf' },
    })
    expect(sendsInserted[0]).toMatchObject({ provider_message_id: 'wamid.42' })
    expect(invoiceUpdates).toHaveLength(0)
    expect(mockSchedule).not.toHaveBeenCalled()
  })

  it('refuses a receipt from StagePay’s number until the receipt template is switched on', async () => {
    vi.stubEnv('WHATSAPP_RECEIPT_TEMPLATE', '')
    invoice.status = 'paid'
    const res = await POST(post({ invoice_id: 'inv-1', to_phone: '75406331' }))
    expect(res.status).toBe(503)
    expect(mockSend).not.toHaveBeenCalled()
  })

  it('refuses a cancelled invoice', async () => {
    invoice.status = 'cancelled'
    const res = await POST(post({ invoice_id: 'inv-1', to_phone: '75406331' }))
    expect(res.status).toBe(400)
    expect(mockSend).not.toHaveBeenCalled()
  })

  it('sends text and button only when the PDF template is not set', async () => {
    vi.stubEnv('WHATSAPP_INVOICE_PDF_TEMPLATE', '')
    await POST(post({ invoice_id: 'inv-1', to_phone: '75406331' }))
    expect(mockSend.mock.calls[0][1].template.name).toBe('invoice_notice')
    expect(mockSend.mock.calls[0][1].template.document).toBeUndefined()
  })

  it('sends a custom message as free text and does not record it as an invoice send', async () => {
    await POST(post({ invoice_id: 'inv-1', to_phone: '75406331', custom_body: 'Thank you, paid in full' }))
    expect(mockSend.mock.calls[0][1].template).toBeUndefined()
    expect(mockSend.mock.calls[0][1].text).toBe('Thank you, paid in full')
    expect(sendsInserted).toHaveLength(0)
  })
})

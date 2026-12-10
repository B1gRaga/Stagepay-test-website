import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

// One invoice sent from StagePay's WhatsApp number: the PDF goes in the same
// message when the PDF template is set, and the send is recorded so the
// delivery webhook can follow it.

const mockSend = vi.fn()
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
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { firm_name: 'Thuto Tuition Centre', name: 'Neo', plan: 'pro' } }) }) }) }),
  }),
}))

const invoice = { id: 'inv-1', status: 'draft', invoice_number: 'INV-202612-042', client_name: 'Owner', total: 1, currency: 'P', due_date: '2026-12-17', public_token: 'tok42' }
const userClient = {
  from: () => ({
    select: () => ({ eq: () => ({ eq: () => ({ single: async () => ({ data: invoice }) }) }) }),
    update: (row: Record<string, unknown>) => ({ eq: async () => { invoiceUpdates.push(row); return { error: null } } }),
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
    expect(invoiceUpdates[0]).toEqual({ status: 'sent' })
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

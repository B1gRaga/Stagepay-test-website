import { createHmac } from 'node:crypto'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

// Meta accepted an invoice with the PDF attached, then reported it couldn't
// fetch the file (131053). The webhook sends the invoice again without the PDF,
// once, however many times Meta repeats the report.

vi.mock('@/lib/logger', () => ({ log: vi.fn(), logError: vi.fn() }))
const mockSend = vi.fn()
vi.mock('@/lib/whatsapp', async (orig) => ({
  ...(await orig<typeof import('@/lib/whatsapp')>()),
  sendWhatsApp: (...a: unknown[]) => mockSend(...a),
}))

type Row = { id: string; status: string; provider_message_id: string | null; invoice_id: string; recipient: string }
let row: Row
let invoiceStatus = 'sent'
const sendUpdates: Record<string, unknown>[] = []

function builder(table: string) {
  const filters: Record<string, unknown> = {}
  let op: 'select' | 'update' = 'select'
  let patch: Record<string, unknown> = {}
  const chain: Record<string, (...a: never[]) => unknown> = {}
  const result = () => {
    if (table === 'invoice_sends' && op === 'update') {
      sendUpdates.push(patch)
      // The claim: matches only while the row still carries this message id.
      if ('provider_message_id' in filters) {
        if (row.provider_message_id !== filters.provider_message_id || row.status === 'failed') return { data: null }
        Object.assign(row, patch); return { data: { id: row.id, invoice_id: row.invoice_id, recipient: row.recipient } }
      }
      Object.assign(row, patch); return { data: null }
    }
    if (table === 'invoice_sends') return { data: row.provider_message_id === filters.provider_message_id ? { id: row.id, status: row.status } : null }
    if (table === 'invoices') return { data: { user_id: 'acct-1', status: invoiceStatus, invoice_number: 'INV-9', total: 1, currency: 'P', due_date: '2026-12-17', public_token: 'tok9', billed_for: null, project: null, invoice_payments: [] } }
    if (table === 'profiles') return { data: { firm_name: 'Thuto Tuition Centre', name: null, business_type: 'tuition_centre' } }
    return { data: null }
  }
  chain.select = () => chain
  chain.update = (p: Record<string, unknown>) => { op = 'update'; patch = p; return chain }
  chain.eq = (k: string, v: unknown) => { filters[k] = v; return chain }
  chain.neq = () => chain
  chain.single = async () => result()
  chain.maybeSingle = async () => result()
  chain.then = (ok: (v: unknown) => unknown) => Promise.resolve(result()).then(ok)
  return chain
}
vi.mock('@/lib/supabase/server', () => ({ createServiceClient: () => ({ from: builder }) }))

import { POST } from '@/app/api/whatsapp/webhook/route'

const SECRET = 'app-secret'
const sign = (raw: string) => 'sha256=' + createHmac('sha256', SECRET).update(raw).digest('hex')
const report = (code: number) => JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: { statuses: [{
  id: 'wamid.pdf', status: 'failed', recipient_id: '26775406331', errors: [{ code, title: 'Media upload error' }],
}] } }] }] })
const deliver = (raw: string) => POST(new NextRequest('https://getstagepay.co/api/whatsapp/webhook', {
  method: 'POST', body: raw, headers: { 'x-hub-signature-256': sign(raw) },
}))

describe('WhatsApp webhook: PDF could not be attached', () => {
  beforeEach(() => {
    process.env.WHATSAPP_APP_SECRET = SECRET
    vi.stubEnv('WHATSAPP_INVOICE_TEMPLATE', 'invoice_notice')
    vi.stubEnv('WHATSAPP_INVOICE_PDF_TEMPLATE', 'invoice_notice_pdf')
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://getstagepay.co')
    row = { id: 'send-1', status: 'sent', provider_message_id: 'wamid.pdf', invoice_id: 'inv-9', recipient: '26775406331' }
    invoiceStatus = 'sent'
    sendUpdates.length = 0
    mockSend.mockReset().mockResolvedValue({ messages: [{ id: 'wamid.plain' }] })
  })

  it('sends the invoice again without the PDF and tracks the new message', async () => {
    expect((await deliver(report(131053))).status).toBe(200)
    expect(mockSend).toHaveBeenCalledOnce()
    const [to, msg] = mockSend.mock.calls[0]
    expect(to).toBe('26775406331')
    expect(msg.template.name).toBe('invoice_notice')
    expect(msg.template.document).toBeUndefined()
    expect(msg.template.buttonParams).toEqual(['tok9'])
    expect(row).toMatchObject({ status: 'sent', provider_message_id: 'wamid.plain', error: null })
  })

  it('sends it once, even when Meta repeats the report', async () => {
    await deliver(report(131053))
    await deliver(report(131053))
    expect(mockSend).toHaveBeenCalledOnce()
  })

  it('does not resend an invoice that has been paid since', async () => {
    invoiceStatus = 'paid'
    await deliver(report(131052))
    expect(mockSend).not.toHaveBeenCalled()
    expect(row.status).toBe('failed')
  })

  it('marks it failed when the plain resend fails too', async () => {
    mockSend.mockRejectedValue(new Error('(#131026) Message undeliverable'))
    await deliver(report(131053))
    expect(row.status).toBe('failed')
    expect(String((row as Row & { error?: string }).error)).toContain('resend failed')
  })

  it('leaves other failures to the normal delivery record', async () => {
    await deliver(report(131026))
    expect(mockSend).not.toHaveBeenCalled()
    expect(row.status).toBe('failed')
    expect(row.provider_message_id).toBe('wamid.pdf')
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'

// The invoice PDF goes in the WhatsApp message when the PDF template is set.
// If Meta refuses that version, the invoice goes again as text and a button,
// unless the refusal is about the number or the pace, which a resend can't fix.

const mockSend = vi.fn()
const logError = vi.fn()
vi.mock('@/lib/whatsapp', async (orig) => ({
  ...(await orig<typeof import('@/lib/whatsapp')>()),
  sendWhatsApp: (...a: unknown[]) => mockSend(...a),
}))
vi.mock('@/lib/logger', () => ({ log: vi.fn(), logError: (...a: unknown[]) => logError(...a) }))

import { sendInvoiceMessage, invoiceMessage } from '@/lib/invoice-whatsapp'

const inv = { invoice_number: 'INV-202612-043', public_token: 'tok123' }
const msg = { params: ['Thuto', 'INV-202612-043', 'P1.00', 'x', '17 Dec 2026'], text: 'fallback text' }
const templateOf = (call: number) => mockSend.mock.calls[call][1].template

describe('sendInvoiceMessage', () => {
  beforeEach(() => {
    mockSend.mockReset().mockResolvedValue({ messages: [{ id: 'wamid.pdf' }] })
    logError.mockReset()
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://getstagepay.co/')
    vi.stubEnv('WHATSAPP_INVOICE_TEMPLATE', 'invoice_notice')
    vi.stubEnv('WHATSAPP_INVOICE_PDF_TEMPLATE', 'invoice_notice_pdf')
  })

  it('attaches the PDF from the public invoice link, named after the invoice', async () => {
    const res = await sendInvoiceMessage('26775406331', inv, msg)
    expect(res).toEqual({ messageId: 'wamid.pdf', withPdf: true })
    expect(mockSend).toHaveBeenCalledOnce()
    expect(templateOf(0)).toMatchObject({
      name: 'invoice_notice_pdf', params: msg.params, buttonParams: ['tok123'],
      document: { link: 'https://getstagepay.co/invoice/tok123/pdf', filename: 'INV-202612-043.pdf' },
    })
  })

  it('sends text and button only when no PDF template is set', async () => {
    vi.stubEnv('WHATSAPP_INVOICE_PDF_TEMPLATE', '')
    const res = await sendInvoiceMessage('26775406331', inv, msg)
    expect(res.withPdf).toBe(false)
    expect(templateOf(0)).toEqual({ name: 'invoice_notice', params: msg.params, buttonParams: ['tok123'] })
  })

  it('falls back to the plain template when Meta refuses the PDF version', async () => {
    mockSend.mockRejectedValueOnce(new Error('(#132001) Template name does not exist in the translation'))
      .mockResolvedValueOnce({ messages: [{ id: 'wamid.plain' }] })
    const res = await sendInvoiceMessage('26775406331', inv, msg)
    expect(res).toEqual({ messageId: 'wamid.plain', withPdf: false })
    expect(templateOf(1).name).toBe('invoice_notice')
    expect(templateOf(1).document).toBeUndefined()
    expect(logError.mock.calls[0][0]).toBe('whatsapp.invoice_pdf_fallback')
  })

  it('does not resend when the number itself is the problem', async () => {
    mockSend.mockRejectedValueOnce(new Error('(#131026) Message undeliverable'))
    await expect(sendInvoiceMessage('26775406331', inv, msg)).rejects.toThrow('131026')
    expect(mockSend).toHaveBeenCalledOnce()
  })

  it('can be told to leave the PDF out (the webhook’s resend)', async () => {
    await sendInvoiceMessage('26775406331', inv, msg, { withoutPdf: true })
    expect(templateOf(0).name).toBe('invoice_notice')
  })

  it('needs the plain template as the fallback', async () => {
    vi.stubEnv('WHATSAPP_INVOICE_TEMPLATE', '')
    mockSend.mockRejectedValueOnce(new Error('(#132001) not approved'))
    await expect(sendInvoiceMessage('26775406331', inv, msg)).rejects.toThrow('132001')
  })
})

describe('invoiceMessage', () => {
  it('fills the five template values from the invoice, with the balance still due', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://getstagepay.co')
    const m = invoiceMessage(
      { invoice_number: 'INV-1', total: 1100, currency: 'P', due_date: '2026-12-13', public_token: 't', billed_for: 'Lesedi', project: 'November fees', invoice_payments: [{ amount: 100 }] },
      { firm_name: 'Thuto Tuition Centre', business_type: 'tuition_centre' },
    )
    expect(m.params[0]).toBe('Thuto Tuition Centre')
    expect(m.params[1]).toBe('INV-1')
    expect(m.params[2]).toBe('P1,000.00')
    expect(m.params[3]).toContain('Lesedi')
    expect(m.params[3]).toContain('November fees')
    expect(m.text).toContain('https://getstagepay.co/invoice/t')
  })
})

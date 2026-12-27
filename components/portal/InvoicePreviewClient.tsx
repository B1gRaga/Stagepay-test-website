'use client'
import { addTransitionType, startTransition, useEffect, useRef, useState, ViewTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { openWhatsApp, publicInvoiceUrl, markInvoiceSent } from '@/lib/wa-link'
import { useSharablePdf, sharePdf } from '@/lib/wa-share'
import { billedForLabel, billedForWaLine } from '@/lib/billed-for'
import { InvoiceStatus, StatusMark, STATUS_CSS } from './InvoiceStatus'
import { FROM_LIST_KEY } from './InvoicesTable'
import { dayMonthYear } from '@/lib/format-date'
import { paidSoFar, balanceDue, todayIso } from '@/lib/payments'

export type PreviewInvoice = {
  id: string
  invoice_number: string
  client_name: string
  client_email: string | null
  client_phone: string | null
  project: string | null
  billed_for?: string | null
  payment_claimed_at?: string | null
  payment_claim_ref?: string | null
  issue_date: string | null
  due_date: string | null
  total: number
  status: string
  currency: string
  public_token?: string | null
  email_sent_at?: string | null
  // When it first went out and how: StagePay's WhatsApp number, the person's own phone (wa.me), or email.
  sent_at?: string | null
  sent_via?: 'whatsapp' | 'whatsapp_link' | 'email' | null
}

// What WhatsApp reported back about a message StagePay sent itself.
export type InvoiceDelivery = {
  status: 'queued' | 'sent' | 'delivered' | 'read' | 'failed' | string
  error: string | null
  created_at: string
}

export type InvoiceReminder = {
  status: string
  send_at: string
  sent_at: string | null
  channel: string
}

export type InvoicePayment = {
  id: string
  amount: number
  paid_on: string
  note: string | null
  created_at: string
}

const UNDO_MS = 5000

const CSS = `
${STATUS_CSS}
  .topbar{height:56px;flex-shrink:0;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:12px;padding:0 28px;background:var(--bg2);}
  .back-link{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 10px 0 6px;margin-left:-6px;border-radius:8px;color:var(--t2);text-decoration:none;font-size:14px;font-weight:600;}
  .back-link:hover{color:var(--t1);background:color-mix(in srgb,var(--t1) 5%,transparent);}
  .top-num{font-size:14px;color:var(--t3);font-variant-numeric:tabular-nums;}
  .content{padding:28px 28px 48px;max-width:980px;margin:0 auto;}
  @media(max-width:768px){.topbar{padding:0 16px;}.content{padding:20px 16px 40px;}}

  .head{display:flex;justify-content:space-between;align-items:flex-end;gap:16px 32px;flex-wrap:wrap;margin-bottom:24px;}
  .head-sub{font-size:14px;color:var(--t2);margin-bottom:6px;}
  .head h1{font-size:24px;font-weight:700;letter-spacing:-.01em;color:var(--t1);line-height:1.2;}
  .amount{font-size:40px;font-weight:700;letter-spacing:-.02em;line-height:1.1;color:var(--t1);font-variant-numeric:tabular-nums;margin-top:10px;}
  .amount .cur{color:var(--t2);font-weight:600;margin-right:2px;}
  .head-meta{font-size:14px;color:var(--t2);margin-top:8px;}
  .head-status .st{font-size:15px;gap:9px;}
  @media(max-width:600px){.amount{font-size:34px;}.head{align-items:flex-start;}}

  .btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;padding:0 16px;border-radius:9px;font:700 14px var(--font-manrope),sans-serif;cursor:pointer;text-decoration:none;border:1px solid var(--line2);background:transparent;color:var(--t1);white-space:nowrap;}
  .btn:hover:not(:disabled){border-color:var(--t3);}
  .btn:disabled{opacity:.55;cursor:default;}
  .btn:focus-visible,.icon-btn:focus-visible,.back-link:focus-visible{outline:2px solid var(--g);outline-offset:2px;}
  .btn.primary{background:var(--g);border-color:var(--g);color:#1F2A44;}
  .btn.primary:hover:not(:disabled){background:#FFB81C;border-color:#FFB81C;}
  .btn[aria-expanded="true"]{background:color-mix(in srgb,var(--t1) 7%,transparent);}
  .btn.primary[aria-expanded="true"]{background:#FFB81C;}

  .actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:16px;}
  .actions .spacer{flex:1;}
  .tools{display:inline-flex;align-items:center;gap:2px;flex-wrap:wrap;}
  .icon-btn{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 10px;border-radius:8px;border:0;background:transparent;color:var(--t2);font:600 13px var(--font-manrope),sans-serif;cursor:pointer;text-decoration:none;}
  .icon-btn:hover{color:var(--t1);background:color-mix(in srgb,var(--t1) 5%,transparent);}
  .icon-btn.danger:hover{color:#E5484D;background:color-mix(in srgb,#E5484D 10%,transparent);}
  @media(max-width:600px){
    .actions .btn{flex:1 1 calc(50% - 4px);}
    .actions .btn.primary{flex-basis:100%;}
    .actions .spacer{display:none;}
    .tools{display:flex;width:100%;justify-content:space-between;}
  }

  .panel{background:var(--bg2);border:1px solid var(--line);border-radius:12px;padding:16px 18px;margin-bottom:16px;animation:rise-in var(--dur-2) var(--ease) both;}
  .panel label{display:block;font-size:13px;font-weight:600;color:var(--t2);margin-bottom:8px;}
  .panel-row{display:flex;gap:8px;flex-wrap:wrap;}
  .panel-input{flex:1;min-width:200px;max-width:340px;height:40px;background:var(--bg);border:1px solid var(--line2);border-radius:8px;padding:0 12px;font:600 14px var(--font-manrope),sans-serif;color:var(--t1);outline:none;transition:border-color var(--dur-1) var(--ease);}
  .panel-input:focus{border-color:var(--g);}
  .claim{display:flex;align-items:center;justify-content:space-between;gap:12px 20px;flex-wrap:wrap;background:color-mix(in srgb,var(--warn) 8%,var(--bg2));border:1px solid color-mix(in srgb,var(--warn) 45%,var(--line));border-radius:12px;padding:14px 18px;margin-bottom:16px;font-size:14px;color:var(--t2);line-height:1.5;}
  .claim b{color:var(--t1);}
  .claim-btns{display:flex;gap:8px;flex-wrap:wrap;}
  .panel-note{font-size:14px;color:var(--t2);margin:0 0 10px;}
  .via{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px;}
  @media(max-width:560px){.via{grid-template-columns:1fr;}}
  .via button{display:grid;gap:2px;text-align:left;padding:10px 12px;border-radius:10px;border:1px solid var(--line2);background:transparent;color:var(--t1);font:inherit;cursor:pointer;}
  .via button b{font-size:14px;font-weight:700;}
  .via button small{font-size:12.5px;color:var(--t2);}
  .via button[aria-checked="true"]{border-color:var(--g);background:color-mix(in srgb,var(--g) 12%,transparent);}
  .via button:disabled{opacity:.5;cursor:default;}
  .via button:focus-visible{outline:2px solid var(--g);outline-offset:2px;}
  .panel-note b{color:var(--t1);}
  .panel-err{color:#E5484D;font-size:13px;margin-top:8px;}
  .panel-ok{color:var(--t1);font-size:13px;margin-top:8px;font-weight:600;}
  .pay-fields{display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;}
  .pay-fields label{margin-bottom:6px;}
  .pay-fields .panel-input{min-width:0;}
  .pay-amt{width:150px;flex:none;}
  .pay-date{width:160px;flex:none;}
  .pay-note{flex:1 1 180px;}
  @media(max-width:600px){.pay-amt,.pay-date{flex:1 1 calc(50% - 4px);width:auto;}}

  /* Payments received so far, oldest first. */
  .pays{list-style:none;background:var(--bg2);border:1px solid var(--line);border-radius:12px;padding:6px 18px;margin-bottom:16px;}
  .pay{display:flex;align-items:center;gap:12px;min-height:44px;font-size:14px;color:var(--t2);border-bottom:1px solid var(--line);}
  .pay:last-child{border-bottom:0;}
  .pay .when{width:96px;flex:none;}
  .pay .what{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  .pay .amt{color:var(--t1);font-weight:600;font-variant-numeric:tabular-nums;}
  .pay.sum{color:var(--t1);font-weight:600;}
  .pay .rm{border:0;background:transparent;color:var(--t3);font:600 13px var(--font-manrope),sans-serif;cursor:pointer;padding:6px 8px;margin-right:-8px;border-radius:6px;}
  .pay .rm:hover{color:#E5484D;}
  .pay .rm:focus-visible{outline:2px solid var(--g);outline-offset:2px;}

  /* Timeline: where this invoice is, in the order it happens. */
  .tl{list-style:none;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));background:var(--bg2);border:1px solid var(--line);border-radius:12px;padding:16px 18px;margin-bottom:20px;}
  .tl-step{position:relative;padding-right:12px;min-width:0;}
  .tl-mark{display:flex;align-items:center;gap:8px;margin-bottom:8px;}
  .tl-mark .track{flex:1;height:2px;border-radius:2px;background:var(--line2);}
  .tl-step.done .track{background:var(--t3);}
  .tl-step:last-child .track{display:none;}
  .tl-title{font-size:14px;font-weight:600;color:var(--t1);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  .tl-step.todo .tl-title{color:var(--t2);font-weight:500;}
  .tl-step.late .tl-title{color:var(--st-late);}
  .tl-when{font-size:13px;color:var(--t2);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  @media(max-width:600px){
    .tl{grid-template-columns:1fr;row-gap:0;padding:14px 16px;}
    .tl-step{display:grid;grid-template-columns:18px 1fr;column-gap:12px;padding:0 0 14px;}
    .tl-step:last-child{padding-bottom:0;}
    .tl-mark{grid-row:1 / span 2;flex-direction:column;align-items:center;margin:0;gap:4px;height:100%;}
    .tl-mark .track{width:2px;height:auto;flex:1;}
  }

  .preview{background:var(--bg2);border:1px solid var(--line);border-radius:12px;overflow:hidden;}
  .preview iframe{width:100%;height:80vh;border:none;display:block;background:#fff;}
  .no-preview{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:18px 20px;font-size:14px;color:var(--t2);}

  .toast{position:fixed;left:50%;bottom:24px;z-index:1300;transform:translateX(-50%);display:flex;align-items:center;gap:14px;min-width:300px;max-width:calc(100vw - 32px);padding:12px 12px 12px 16px;border-radius:12px;background:#111827;color:#FAF7F0;font-size:14px;box-shadow:0 12px 32px rgba(0,0,0,.3);overflow:hidden;animation:toast-in var(--dur-2) var(--ease) both;}
  .toast .msg{flex:1;}
  .toast button{height:32px;padding:0 12px;border-radius:8px;border:0;background:rgba(250,247,240,.12);color:#FAF7F0;font:700 13px var(--font-manrope),sans-serif;cursor:pointer;}
  .toast button:hover{background:rgba(250,247,240,.2);}
  .toast .timer{position:absolute;left:0;bottom:0;height:3px;width:100%;background:var(--g);transform-origin:left;animation:toast-timer ${UNDO_MS}ms linear both;}
  @media(max-width:768px){.toast{bottom:calc(72px + env(safe-area-inset-bottom,0px));}}
  @keyframes toast-in{from{opacity:0;transform:translate(-50%,10px)}}
  @keyframes toast-timer{to{transform:scaleX(0)}}

  .modal-backdrop{position:fixed;inset:0;background:rgba(10,14,24,.55);z-index:1200;display:flex;align-items:center;justify-content:center;padding:20px;animation:fade-in var(--dur-2) var(--ease) both;}
  .modal{background:var(--bg2);border:1px solid var(--line2);border-radius:14px;width:100%;max-width:380px;padding:22px 22px 18px;box-shadow:0 24px 64px rgba(0,0,0,.35);animation:rise-in var(--dur-2) var(--ease) both;}
  .modal h2{font-size:16px;font-weight:700;color:var(--t1);}
  .modal p{font-size:14px;color:var(--t2);margin-top:6px;}
  .modal-actions{display:flex;gap:10px;justify-content:flex-end;margin-top:20px;}
  .btn.danger{background:#E5484D;border-color:#E5484D;color:#fff;}
  @keyframes fade-in{from{opacity:0}}
  @keyframes rise-in{from{opacity:0;transform:translateY(8px)}}
  @media (prefers-reduced-motion: reduce){
    .panel,.toast,.modal,.modal-backdrop{animation:none;}
    .toast .timer{animation:none;display:none;}
  }
`

function fmt(n: number, sym: string) {
  return `${sym}${Number(n).toLocaleString('en', { minimumFractionDigits: 2 })}`
}

function fmtDate(d: string | null | undefined) {
  if (!d) return '—'
  const [y, m, day] = d.slice(0, 10).split('-')
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${parseInt(day)} ${months[parseInt(m) - 1]} ${y}`
}

function shortDate(d: string) {
  return fmtDate(d).split(' ').slice(0, 2).join(' ')
}

type Step = { key: string; title: string; when?: string; state: 'done' | 'todo' | 'late'; mark: 'draft' | 'sent' | 'reminded' | 'late' | 'paid' | 'cancelled' }

// Only what StagePay records: created, sent (and, for a message StagePay sent
// itself, what WhatsApp reported back), reminders sent or booked, and paid / due.
// A paid invoice that never went out was paid at the counter: a walk-in receipt.
function timeline(inv: PreviewInvoice, reminders: InvoiceReminder[], createdBy?: string | null, owed?: string | null, delivery?: InvoiceDelivery | null): Step[] {
  const sentAt = inv.sent_at ?? inv.email_sent_at ?? undefined
  const via = inv.sent_via === 'email' || (!inv.sent_via && inv.email_sent_at) ? ' by email' : inv.sent_via ? ' on WhatsApp' : ''
  const atCounter = inv.status === 'paid' && !sentAt
  const isSent = !atCounter && (!['draft', 'cancelled'].includes(inv.status) || !!sentAt)
  const done = reminders.filter(r => r.status === 'sent')
  const next = reminders.find(r => r.status === 'scheduled')
  const times = done.length === 1 ? 'once' : done.length === 2 ? 'twice' : `${done.length} times`

  // "Sent on WhatsApp · Delivered" when StagePay sent it and WhatsApp reported back.
  const report = delivery && inv.sent_via === 'whatsapp'
    ? delivery.status === 'failed' ? 'failed' : delivery.status === 'read' ? 'Read' : delivery.status === 'delivered' ? 'Delivered' : 'Sent to WhatsApp'
    : null
  const sentStep: Step = report === 'failed'
    ? { key: 'sent', title: 'WhatsApp could not deliver it', when: delivery?.error?.replace(/^\d+\s*/, '') || 'Try sending it from your phone', state: 'late', mark: 'late' }
    : { key: 'sent', title: `Sent${via}`, when: [sentAt ? fmtDate(sentAt) : '', report].filter(Boolean).join(' · ') || undefined, state: 'done', mark: 'sent' }

  const steps: Step[] = [
    { key: 'created', title: createdBy ? `Created by ${createdBy}` : 'Created', when: fmtDate(inv.issue_date), state: 'done', mark: 'sent' },
    atCounter
      ? { key: 'sent', title: 'Paid at counter', when: 'No invoice needed to go out', state: 'done', mark: 'paid' }
      : isSent
        ? sentStep
        : { key: 'sent', title: 'Not sent yet', when: 'Send it on WhatsApp', state: 'todo', mark: 'draft' },
    done.length
      ? { key: 'reminded', title: `Reminded ${times}`, when: next ? `Next ${shortDate(next.send_at)}` : `Last ${fmtDate(done[done.length - 1].sent_at ?? done[done.length - 1].send_at)}`, state: 'done', mark: 'reminded' }
      : { key: 'reminded', title: next ? 'Reminder booked' : 'No reminders', when: next ? fmtDate(next.send_at) : undefined, state: 'todo', mark: 'draft' },
  ]
  if (inv.status === 'paid') steps.push({ key: 'paid', title: 'Paid', state: 'done', mark: 'paid' })
  else if (inv.status === 'cancelled') steps.push({ key: 'paid', title: 'Cancelled', state: 'todo', mark: 'cancelled' })
  else if (owed) steps.push({ key: 'paid', title: 'Part paid', when: `${owed} still owed`, state: inv.status === 'overdue' ? 'late' : 'todo', mark: inv.status === 'overdue' ? 'late' : 'draft' })
  else if (inv.status === 'overdue') steps.push({ key: 'paid', title: 'Not paid', when: inv.due_date ? `Was due ${fmtDate(inv.due_date)}` : undefined, state: 'late', mark: 'late' })
  else steps.push({ key: 'paid', title: 'Not paid yet', when: inv.due_date ? `Due ${fmtDate(inv.due_date)}` : undefined, state: 'todo', mark: 'draft' })
  return steps
}

export default function InvoicePreviewClient({ invoice: initial, reminders = [], payments: initialPayments = [], delivery = null, createdBy = null, businessType = null, stagePaySend = 'off', stagePayReceipts = false }: { invoice: PreviewInvoice; reminders?: InvoiceReminder[]; payments?: InvoicePayment[]; delivery?: InvoiceDelivery | null; createdBy?: string | null; businessType?: string | null; stagePaySend?: 'ok' | 'plan' | 'verify' | 'off'; stagePayReceipts?: boolean }) {
  const router = useRouter()
  const [invoice, setInvoice] = useState(initial)
  const [panel, setPanel] = useState<'email' | 'whatsapp' | 'payment' | null>(null)
  const [payments, setPayments] = useState(initialPayments)
  const [payAmount, setPayAmount] = useState('')
  const [payDate, setPayDate] = useState(todayIso())
  const [payNote, setPayNote] = useState('')
  const [paySaving, setPaySaving] = useState(false)
  const [sendEmail, setSendEmail] = useState(initial.client_email || '')
  const [sendPhone, setSendPhone] = useState(initial.client_phone || '')
  const [sending, setSending] = useState(false)
  const [sendErr, setSendErr] = useState('')
  const [sendOk, setSendOk] = useState(false)
  const [toast, setToast] = useState<{ msg: string; undo: boolean } | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [cancelErr, setCancelErr] = useState('')

  // Browsers without a built-in PDF viewer (Android Chrome, in-editor browsers) download a
  // framed PDF instead of showing it, so they get an "Open the PDF" card. Unknown until mounted.
  const [pdfInline, setPdfInline] = useState<boolean | null>(null)
  useEffect(() => { setPdfInline(navigator.pdfViewerEnabled !== false) }, [])

  // Arriving with ?panel=whatsapp|email (a walk-in receipt from New Invoice)
  // opens that send panel straight away.
  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get('panel')
    if (want === 'whatsapp' || want === 'email') {
      setPanel(want)
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [])

  // A "mark as paid" waits UNDO_MS before it is saved, because paid can't be reversed on the server.
  const pendingPaid = useRef<{ timer: ReturnType<typeof setTimeout>; prev: string } | null>(null)

  const sym = invoice.currency || 'P'

  const paid  = paidSoFar(payments)
  const owing = balanceDue(invoice.total, payments)

  function openPanel(which: 'email' | 'whatsapp' | 'payment') {
    setSendErr(''); setSendOk(false); setPdfShared(false)
    if (which === 'payment') { setPayAmount(owing.toFixed(2)); setPayDate(todayIso()); setPayNote('') }
    setPanel(prev => prev === which ? null : which)
  }

  async function recordPayment() {
    setPaySaving(true); setSendErr('')
    try {
      const res = await fetch(`/api/invoices/${invoice.id}/payments`, {
        method: 'POST', credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ amount: Number(payAmount), paid_on: payDate, note: payNote }),
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Couldn’t record the payment')
      setPayments(d.payments)
      setInvoice(i => ({ ...i, status: d.status }))
      setPanel(null)
      setToast({ msg: d.status === 'paid' ? `${invoice.invoice_number} is paid in full.` : `${fmt(Number(payAmount), sym)} recorded.`, undo: false })
      router.refresh() // so the sidebar's "collected" figure moves with the payment
    } catch (e: any) {
      setSendErr(e.message)
    } finally {
      setPaySaving(false)
    }
  }

  async function removePayment(p: InvoicePayment) {
    const prev = payments
    setPayments(list => list.filter(x => x.id !== p.id))
    try {
      const res = await fetch(`/api/invoices/${invoice.id}/payments?payment=${p.id}`, { method: 'DELETE', credentials: 'include' })
      if (!res.ok) throw new Error()
      setToast({ msg: `Payment of ${fmt(p.amount, sym)} removed.`, undo: false })
    } catch {
      setPayments(prev)
      setToast({ msg: 'Couldn’t remove it. Try again.', undo: false })
    }
  }

  // Once an invoice is paid, Email/WhatsApp forward a paid receipt instead of the original invoice.
  const paidMode = invoice.status === 'paid'
  // An invoice can go from StagePay's number (approved template with the PDF
  // and a View button). A paid one goes as a receipt, which needs the receipt
  // template switched on (stagePayReceipts); until then receipts go from the
  // person's own WhatsApp.
  const canStagePay = invoice.status !== 'cancelled' && stagePaySend !== 'off' && (!paidMode || stagePayReceipts)
  const [waVia, setWaVia] = useState<'stagepay' | 'own'>(stagePaySend === 'ok' && (!paidMode || stagePayReceipts) ? 'stagepay' : 'own')
  const viaStagePay = canStagePay && waVia === 'stagepay'

  // On phones the PDF itself is shared through the share menu; linkOnly after a failed share.
  const [linkOnly, setLinkOnly] = useState(false)
  const [pdfShared, setPdfShared] = useState(false)
  const pdf = useSharablePdf(
    panel === 'whatsapp' && !viaStagePay && !linkOnly ? `/api/invoices/${invoice.id}/pdf${paidMode ? '?paid=true' : ''}` : null,
    `${invoice.invoice_number}.pdf`,
  )
  const sharing = !!pdf.file || pdf.preparing

  async function sendEmailNow() {
    setSending(true); setSendErr(''); setSendOk(false)
    try {
      const res = await fetch('/api/email/send', {
        method: 'POST', credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ invoice_id: invoice.id, to_email: sendEmail, paid_stamp: paidMode }),
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Failed to send email')
      setSendOk(true)
      if (invoice.status === 'draft') setInvoice(prev => ({ ...prev, status: 'sent' }))
    } catch (e: any) {
      setSendErr(e.message)
    } finally {
      setSending(false)
    }
  }

  async function sendFromStagePay() {
    setSendErr(''); setSendOk(false)
    if (sendPhone.replace(/\D/g, '').length < 7) { setSendErr('Enter the number with country code, e.g. +267 71 234 567'); return }
    setSending(true)
    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST', credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ invoice_id: invoice.id, to_phone: sendPhone }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'WhatsApp couldn’t send it. Try again, or send it from your own WhatsApp.')
      setSendOk(true)
      if (invoice.status === 'draft') setInvoice(prev => ({ ...prev, status: 'sent', sent_via: 'whatsapp', sent_at: new Date().toISOString() }))
      router.refresh()
    } catch (e: any) {
      setSendErr(e.message)
    } finally {
      setSending(false)
    }
  }

  async function sendWhatsAppNow() {
    setSendErr(''); setSendOk(false)
    const amount = `${sym}${(paidMode ? Number(invoice.total) : owing).toLocaleString('en', { minimumFractionDigits: 2 })}`
    const link = publicInvoiceUrl(invoice.public_token)
    const bfLine = billedForWaLine(businessType, invoice.billed_for)
    // "by Cash" when the last payment says how it came in (walk-in receipts do).
    const lastNote = [...payments].sort((a, b) => a.paid_on.localeCompare(b.paid_on)).pop()?.note
    const how = lastNote ? ` by ${lastNote}` : ''
    const paidText = `Hi ${invoice.client_name} 👋\n\nThank you — your payment of *${amount}*${how} for invoice *${invoice.invoice_number}* has been received. ✅${bfLine ? `\n${bfLine}` : ''}\n\nYour receipt: ${link || 'attached'}\n\nWe appreciate your business!`
    const amountLine = `*${invoice.invoice_number}* for *${amount}*${invoice.due_date ? `, due ${dayMonthYear(invoice.due_date)}` : ''}.${bfLine ? `\n${bfLine}` : ''}`
    const intro = `Here is invoice ${amountLine}`
    const recordSend = () => {
      setSendOk(true)
      if (invoice.status === 'draft') {
        setInvoice(prev => ({ ...prev, status: 'sent' }))
        markInvoiceSent(invoice.id)
      }
    }

    // Step 2 after a PDF share: WhatsApp drops text that comes with a shared
    // file, so the message goes to their chat by wa.me and lands under the PDF.
    if (pdfShared) {
      if (sendPhone.replace(/\D/g, '').length < 7) {
        setSendErr('Enter the number with country code, e.g. +267 71 234 567')
        return
      }
      openWhatsApp(sendPhone, paidMode ? paidText : [`Hi ${invoice.client_name} 👋`, ``, `The PDF above is invoice ${amountLine}`, link ? `\nView it online: ${link}` : '', ``, `Thank you for your business!`].join('\n'))
      setPdfShared(false)
      setSendOk(true)
      return
    }

    // Phone: share the PDF itself. The share must start before any await.
    if (pdf.file) {
      const text = paidMode ? paidText : [`Hi ${invoice.client_name} 👋`, ``, intro, link ? `\nView it online: ${link}` : '', ``, `Thank you for your business!`].join('\n')
      const result = await sharePdf(pdf.file, text)
      if (result === 'shared') { recordSend(); setSendOk(false); setPdfShared(true) }
      else if (result === 'failed') {
        setLinkOnly(true)
        setSendErr('The share menu didn’t open. Tap the button again to send a link instead.')
      }
      return
    }

    if (sendPhone.replace(/\D/g, '').length < 7) {
      setSendErr('Enter the number with country code, e.g. +267 71 234 567')
      return
    }
    openWhatsApp(sendPhone, paidMode ? paidText : [
      `Hi ${invoice.client_name} 👋`,
      ``,
      intro,
      link ? `\nView and download it here:\n${link}` : '',
      ``,
      `Thank you for your business!`,
    ].join('\n'))
    recordSend()
  }

  function savePaid(keepalive = false) {
    const p = pendingPaid.current
    if (!p) return
    clearTimeout(p.timer)
    pendingPaid.current = null
    fetch(`/api/invoices/${invoice.id}`, {
      method: 'PATCH', credentials: 'include', keepalive,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'paid' }),
    }).then(res => {
      if (!res.ok) throw new Error()
      setToast(t => (t?.undo ? null : t))
      // The server records whatever was still owed as received today
      setPayments(list => {
        const rest = balanceDue(invoice.total, list)
        return rest > 0 ? [...list, { id: `paid-${Date.now()}`, amount: rest, paid_on: todayIso(), note: null, created_at: new Date().toISOString() }] : list
      })
      router.refresh()
    }).catch(() => {
      setInvoice(prev => ({ ...prev, status: p.prev }))
      setToast({ msg: 'Couldn’t mark it as paid. Try again.', undo: false })
    })
  }

  function markAsPaid() {
    if (pendingPaid.current) return
    const prev = invoice.status
    setInvoice(i => ({ ...i, status: 'paid' }))
    setPanel(null)
    setToast({ msg: `${invoice.invoice_number} marked as paid.`, undo: true })
    pendingPaid.current = { prev, timer: setTimeout(() => savePaid(), UNDO_MS) }
  }

  // "Not received": clear the client's claim so reminders carry on.
  function rejectClaim() {
    const prev = { payment_claimed_at: invoice.payment_claimed_at, payment_claim_ref: invoice.payment_claim_ref }
    setInvoice(i => ({ ...i, payment_claimed_at: null, payment_claim_ref: null }))
    fetch(`/api/invoices/${invoice.id}`, {
      method: 'PATCH', credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ clear_payment_claim: true }),
    }).then(res => {
      if (!res.ok) throw new Error()
      setToast({ msg: 'Cleared. Reminders carry on as planned.', undo: false })
    }).catch(() => {
      setInvoice(i => ({ ...i, ...prev }))
      setToast({ msg: 'Couldn’t clear it. Try again.', undo: false })
    })
  }

  function undoPaid() {
    const p = pendingPaid.current
    if (!p) return
    clearTimeout(p.timer)
    pendingPaid.current = null
    setInvoice(i => ({ ...i, status: p.prev }))
    setToast(null)
  }

  // Leaving the page (in-app or closing the tab) saves a pending "paid" straight away.
  useEffect(() => {
    const flush = () => savePaid(true)
    window.addEventListener('pagehide', flush)
    return () => { window.removeEventListener('pagehide', flush); flush() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!toast || toast.undo) return
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [toast])

  // Back to the list through history when we came from it and nothing changed here:
  // the cached list shows instantly, so the name and amount morph back into their row.
  // After a status change, a normal navigation fetches the list fresh instead.
  function goBack(e: React.MouseEvent<HTMLAnchorElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    let fromList = false
    try { fromList = sessionStorage.getItem(FROM_LIST_KEY) === invoice.id } catch {}
    if (!fromList || invoice.status !== initial.status || pendingPaid.current) return
    e.preventDefault()
    try { sessionStorage.removeItem(FROM_LIST_KEY) } catch {}
    startTransition(() => {
      addTransitionType('nav-back')
      router.back()
    })
  }

  async function confirmDelete() {
    setDeleting(true)
    try {
      const res = await fetch(`/api/invoices/${invoice.id}`, { method: 'DELETE', credentials: 'include' })
      if (res.ok) router.push('/invoices')
      else setDeleting(false)
    } catch {
      setDeleting(false)
    }
  }

  // Once it has gone out, an invoice stays on record: no editing or deleting.
  // A mistake is put right by cancelling it and issuing a corrected copy.
  async function confirmCancel() {
    setCancelling(true); setCancelErr('')
    try {
      const res = await fetch(`/api/invoices/${invoice.id}`, {
        method: 'PATCH', credentials: 'include', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'cancelled' }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Couldn’t cancel it. Try again.')
      setInvoice(prev => ({ ...prev, status: 'cancelled' }))
      setCancelOpen(false)
      setToast({ msg: `${invoice.invoice_number} is cancelled. It stays in your records.`, undo: false })
    } catch (e) {
      setCancelErr(e instanceof Error ? e.message : 'Couldn’t cancel it. Try again.')
    } finally {
      setCancelling(false)
    }
  }

  const isDraft = invoice.status === 'draft'
  const canCancel = invoice.status === 'sent' || invoice.status === 'overdue'
  const canMarkPaid = invoice.status === 'sent' || invoice.status === 'overdue'
  const claimOpen = canMarkPaid && !!invoice.payment_claimed_at
  const steps = timeline(invoice, reminders, createdBy, paid > 0 && invoice.status !== 'paid' ? fmt(owing, sym) : null, delivery)
  const reminderCount = reminders.filter(r => r.status === 'sent').length

  return (
    <ViewTransition
      enter={{ 'nav-forward': 'nav-forward', 'nav-back': 'nav-back', default: 'none' }}
      exit={{ 'nav-forward': 'nav-forward', 'nav-back': 'nav-back', default: 'none' }}
      default="none"
    >
    <div>
      <style>{CSS}</style>

      <div className="topbar">
        <Link href="/invoices" className="back-link press" transitionTypes={['nav-back']} onClick={goBack}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M10 3L5 8l5 5"/></svg>
          Invoices
        </Link>
        <span className="top-num">{invoice.invoice_number}</span>
      </div>

      <div className="content">
        <div className="head">
          <div>
            <div className="head-sub">{invoice.invoice_number}{invoice.billed_for ? ` · ${billedForLabel(businessType)}: ${invoice.billed_for}` : ''}{invoice.project ? ` · ${invoice.project}` : ''}</div>
            <ViewTransition name={`inv-client-${invoice.id}`} share="inv-shared">
              <h1>{invoice.client_name}</h1>
            </ViewTransition>
            <ViewTransition name={`inv-amt-${invoice.id}`} share="inv-shared">
              <div className="amount"><span className="cur">{sym}</span>{fmt(Number(invoice.total || 0), '')}</div>
            </ViewTransition>
            <div className="head-meta">Issued {fmtDate(invoice.issue_date)}{invoice.due_date ? ` · Due ${fmtDate(invoice.due_date)}` : ''}</div>
            {paid > 0 && invoice.status !== 'paid' && (
              <div className="head-meta">{fmt(paid, sym)} paid · <b>{fmt(owing, sym)} still owed</b></div>
            )}
          </div>
          <div className="head-status" aria-live="polite">
            <InvoiceStatus status={invoice.status} due_date={invoice.due_date} reminders_sent={reminderCount} size={20} />
          </div>
        </div>

        {claimOpen && (
          <div className="claim" role="status">
            <div>
              <b>{invoice.client_name} says they’ve paid</b>{invoice.payment_claim_ref ? <> · reference <b>{invoice.payment_claim_ref}</b></> : null} · {fmtDate(invoice.payment_claimed_at)}
              <br />Check your MyZaka, Orange Money or bank messages, then confirm. Reminders are on hold until you do.
            </div>
            <div className="claim-btns">
              <button type="button" className="btn primary press" onClick={markAsPaid}>Confirm paid</button>
              <button type="button" className="btn press" onClick={rejectClaim}>Not received</button>
            </div>
          </div>
        )}

        <div className="actions">
          <button type="button" className="btn primary press" onClick={() => openPanel('whatsapp')} aria-expanded={panel === 'whatsapp'}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M2 14l1.3-3.9A6 6 0 1 1 6.3 13L2 14z"/></svg>
            {paidMode ? 'Send receipt on WhatsApp' : 'Send on WhatsApp'}
          </button>
          <button type="button" className="btn press" onClick={() => openPanel('email')} aria-expanded={panel === 'email'}>
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="1" y="3" width="14" height="10" rx="2"/><path d="M1 6l7 4 7-4"/></svg>
            Email
          </button>
          {canMarkPaid && (
            <button type="button" className="btn press" onClick={markAsPaid}>
              <StatusMark mark="paid" size={16} />
              Mark as paid
            </button>
          )}
          {canMarkPaid && (
            <button type="button" className="btn press" onClick={() => openPanel('payment')} aria-expanded={panel === 'payment'}>
              Record payment
            </button>
          )}
          <span className="spacer" />
          <span className="tools">
            <a className="icon-btn press" href={`/api/invoices/${invoice.id}/pdf`}>
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M8 2v9m0 0l-3-3m3 3l3-3M2 13.5h12"/></svg>
              PDF
            </a>
            <a className="icon-btn press" href={`/api/invoices/${invoice.id}/pdf?view=true`} target="_blank" rel="noreferrer">
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M4 6V2h8v4M4 12H2V7h12v5h-2M4 10h8v4H4z"/></svg>
              Print
            </a>
            {isDraft ? (
              <>
                <Link className="icon-btn press" href={`/new-invoice?edit=${invoice.id}`}>
                  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M11 2l3 3-9 9H2v-3L11 2z"/></svg>
                  Edit
                </Link>
                <button type="button" className="icon-btn danger press" onClick={() => setDeleteOpen(true)}>
                  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M2.5 4h11M6 4V2.5h4V4M6.5 7v4.5M9.5 7v4.5M3.5 4l.8 9.5h7.4l.8-9.5"/></svg>
                  Delete
                </button>
              </>
            ) : (
              <>
                <Link className="icon-btn press" href={`/new-invoice?copy=${invoice.id}`} title="Start a new invoice from this one">
                  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="1.5"/><path d="M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5"/></svg>
                  Copy
                </Link>
                {canCancel && (
                  <button type="button" className="icon-btn danger press" onClick={() => { setCancelErr(''); setCancelOpen(true) }}>
                    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M3.8 12.2l8.4-8.4"/></svg>
                    Cancel
                  </button>
                )}
              </>
            )}
          </span>
        </div>

        {panel === 'whatsapp' && (
          <div className="panel">
            {canStagePay && (
              <div className="via" role="radiogroup" aria-label="Send from">
                <button type="button" role="radio" aria-checked={waVia === 'stagepay'} disabled={stagePaySend !== 'ok'} onClick={() => setWaVia('stagepay')}>
                  <b>From StagePay’s WhatsApp</b><small>PDF and a View button, with delivered and read ticks</small>
                </button>
                <button type="button" role="radio" aria-checked={waVia === 'own'} onClick={() => setWaVia('own')}>
                  <b>From my WhatsApp</b><small>Opens WhatsApp on this phone; you tap send</small>
                </button>
              </div>
            )}
            {canStagePay && stagePaySend === 'verify' && <p className="panel-note">To send from StagePay’s number, verify your business first. <Link href="/settings?panel=verify">Verify now</Link></p>}
            {canStagePay && stagePaySend === 'plan' && <p className="panel-note">Sending from StagePay’s number comes with Pro and Business. <Link href="/settings?panel=plan">See plans</Link></p>}
            {viaStagePay ? (
              <>
                <label htmlFor="wa-to-sp">{paidMode ? 'Send the receipt to WhatsApp number' : 'Send to WhatsApp number'}</label>
                <div className="panel-row">
                  <input id="wa-to-sp" className="panel-input" type="tel" value={sendPhone} onChange={e => setSendPhone(e.target.value)} placeholder="+267 71 234 567" autoFocus />
                  <button type="button" className="btn primary press" onClick={sendFromStagePay} disabled={sending || !sendPhone}>{sending ? 'Sending…' : paidMode ? 'Send receipt' : 'Send on WhatsApp'}</button>
                </div>
              </>
            ) : pdfShared ? (
              <>
                <p className="panel-note">PDF shared. Now send the message, so it shows under the PDF in <b>{invoice.client_name}</b>’s chat.</p>
                <div className="panel-row">
                  <input id="wa-to" className="panel-input" type="tel" aria-label="Their WhatsApp number" value={sendPhone} onChange={e => setSendPhone(e.target.value)} placeholder="+267 71 234 567" />
                  <button type="button" className="btn primary press" onClick={sendWhatsAppNow} disabled={!sendPhone}>Send the message</button>
                </div>
              </>
            ) : sharing ? (
              <>
                <p className="panel-note">Your phone’s share menu opens with the {paidMode ? 'paid receipt' : 'invoice'} PDF. Choose <b>WhatsApp</b>, then <b>{invoice.client_name}</b>{sendPhone ? <> ({sendPhone})</> : null}.</p>
                <div className="panel-row">
                  <button type="button" className="btn primary press" onClick={sendWhatsAppNow} disabled={pdf.preparing}>{pdf.preparing ? 'Preparing PDF…' : 'Share PDF'}</button>
                </div>
              </>
            ) : (
              <>
                <label htmlFor="wa-to">{paidMode ? 'Send paid confirmation to WhatsApp number' : 'Send to WhatsApp number'}</label>
                <div className="panel-row">
                  <input id="wa-to" className="panel-input" type="tel" value={sendPhone} onChange={e => setSendPhone(e.target.value)} placeholder="+267 71 234 567" autoFocus />
                  <button type="button" className="btn primary press" onClick={sendWhatsAppNow} disabled={!sendPhone}>Open in WhatsApp</button>
                </div>
              </>
            )}
            {sendErr && <div className="panel-err">{sendErr}</div>}
            {sendOk && <div className="panel-ok">{viaStagePay ? 'Sent from StagePay’s WhatsApp. You’ll see here when it’s delivered.' : 'WhatsApp opened. Tap send there to deliver it.'}</div>}
          </div>
        )}
        {panel === 'email' && (
          <div className="panel">
            <label htmlFor="em-to">{paidMode ? 'Send paid confirmation to email' : 'Send to email'}</label>
            <div className="panel-row">
              <input id="em-to" className="panel-input" type="email" value={sendEmail} onChange={e => setSendEmail(e.target.value)} placeholder="client@example.com" autoFocus />
              <button type="button" className="btn primary press" onClick={sendEmailNow} disabled={sending || !sendEmail}>{sending ? 'Sending…' : 'Send email'}</button>
            </div>
            {sendErr && <div className="panel-err">{sendErr}</div>}
            {sendOk && <div className="panel-ok">Sent.</div>}
          </div>
        )}
        {panel === 'payment' && (
          <div className="panel">
            <p className="panel-note">Record money {invoice.client_name} has paid. <b>{fmt(owing, sym)}</b> is still owed; when it’s all in, the invoice is marked paid.</p>
            <form className="pay-fields" onSubmit={e => { e.preventDefault(); recordPayment() }}>
              <div className="pay-amt">
                <label htmlFor="pay-amt">Amount ({sym})</label>
                <input id="pay-amt" className="panel-input" type="number" inputMode="decimal" min="0.01" step="0.01" max={owing} value={payAmount} onChange={e => setPayAmount(e.target.value)} autoFocus required />
              </div>
              <div className="pay-date">
                <label htmlFor="pay-date">Paid on</label>
                <input id="pay-date" className="panel-input" type="date" max={todayIso()} value={payDate} onChange={e => setPayDate(e.target.value)} required />
              </div>
              <div className="pay-note">
                <label htmlFor="pay-note">Note (optional)</label>
                <input id="pay-note" className="panel-input" type="text" maxLength={60} value={payNote} onChange={e => setPayNote(e.target.value)} placeholder="e.g. Orange Money ref" />
              </div>
              <button type="submit" className="btn primary press" disabled={paySaving || !(Number(payAmount) > 0)}>{paySaving ? 'Saving…' : 'Save payment'}</button>
            </form>
            {sendErr && <div className="panel-err">{sendErr}</div>}
          </div>
        )}

        {payments.length > 0 && (
          <ul className="pays" aria-label="Payments received">
            {payments.map(p => (
              <li key={p.id} className="pay">
                <span className="when">{fmtDate(p.paid_on)}</span>
                <span className="what">{p.note || 'Payment'}</span>
                <span className="amt">{fmt(p.amount, sym)}</span>
                {invoice.status !== 'paid' && !p.id.startsWith('paid-') && (
                  <button type="button" className="rm" onClick={() => removePayment(p)} aria-label={`Remove payment of ${fmt(p.amount, sym)} on ${fmtDate(p.paid_on)}`}>Remove</button>
                )}
              </li>
            ))}
            {payments.length > 1 && (
              <li className="pay sum">
                <span className="when" />
                <span className="what">Paid so far</span>
                <span className="amt">{fmt(paid, sym)}</span>
              </li>
            )}
          </ul>
        )}

        <ol className="tl" aria-label="Invoice timeline">
          {steps.map(s => (
            <li key={s.key} className={`tl-step ${s.state}`}>
              <div className="tl-mark"><StatusMark mark={s.mark} /><span className="track" /></div>
              <div>
                <div className="tl-title">{s.title}</div>
                {s.when && <div className="tl-when">{s.when}</div>}
              </div>
            </li>
          ))}
        </ol>

        <div className="preview">
          {pdfInline === true && (
            <iframe src={`/api/invoices/${invoice.id}/pdf?view=true`} title={`Invoice ${invoice.invoice_number}`} />
          )}
          {pdfInline === false && (
            <div className="no-preview">
              <p>This browser can’t show the invoice here.</p>
              <a className="btn press" href={`/api/invoices/${invoice.id}/pdf?view=true`} target="_blank" rel="noreferrer">Open the PDF</a>
            </div>
          )}
        </div>
      </div>

      {toast && (
        <div className="toast" role="status">
          <span className="msg">{toast.msg}</span>
          {toast.undo && <button type="button" onClick={undoPaid}>Undo</button>}
          {toast.undo && <span className="timer" aria-hidden="true" />}
        </div>
      )}

      {cancelOpen && (
        <div className="modal-backdrop" onClick={() => !cancelling && setCancelOpen(false)}>
          <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="cancel-title" onClick={e => e.stopPropagation()}>
            <h2 id="cancel-title">Cancel {invoice.invoice_number}?</h2>
            <p>It stays in your records marked Cancelled, and no more reminders go out. Sent invoices can’t be edited or deleted, so to fix a mistake, cancel it and use Copy to issue a corrected one.</p>
            {cancelErr && <p role="alert" style={{ color: 'var(--red, #C0392B)' }}>{cancelErr}</p>}
            <div className="modal-actions">
              <button type="button" className="btn press" onClick={() => setCancelOpen(false)} autoFocus>Keep it</button>
              <button type="button" className="btn danger press" onClick={confirmCancel} disabled={cancelling}>{cancelling ? 'Cancelling' : 'Cancel invoice'}</button>
            </div>
          </div>
        </div>
      )}

      {deleteOpen && (
        <div className="modal-backdrop" onClick={() => !deleting && setDeleteOpen(false)}>
          <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="del-title" onClick={e => e.stopPropagation()}>
            <h2 id="del-title">Delete {invoice.invoice_number}?</h2>
            <p>It will be removed for good, along with its reminders.</p>
            <div className="modal-actions">
              <button type="button" className="btn press" onClick={() => setDeleteOpen(false)} autoFocus>Keep it</button>
              <button type="button" className="btn danger press" onClick={confirmDelete} disabled={deleting}>{deleting ? 'Deleting' : 'Delete'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
    </ViewTransition>
  )
}

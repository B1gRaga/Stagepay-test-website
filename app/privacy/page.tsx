import type { Metadata } from 'next'
import Link from 'next/link'
import { LegalShell, LEGAL_CONTACT as CONTACT } from '@/components/legal/LegalShell'
import { activeProvider } from '@/lib/billing'

export const metadata: Metadata = {
  title: 'Privacy notice — StagePay',
  description: 'What StagePay collects, why, who else receives it, and how to have it changed or removed.',
}

const UPDATED = '11 December 2026'

// Every outside service that receives personal data. Keep this list in step
// with the code: adding a service means adding a row here.
const SERVICES: { name: string; what: string; where: string }[] = [
  { name: 'Supabase', what: 'Our database and sign-in. Holds your account, business details, clients, invoices and the waitlist.', where: 'Ireland (EU)' },
  { name: 'Vercel', what: 'Hosts the website and app. Counts page visits and measures page speed without cookies or tracking you between sites.', where: 'Outside Botswana' },
  { name: 'Sentry', what: 'Error reports, so we can fix what breaks. For a small share of visits, and when an error happens, it records how the page changed, with all text hidden and images blocked.', where: 'Outside Botswana' },
  { name: 'Resend', what: 'Sends emails: invoices and reminders you send, sign-in and password emails, and plan notices.', where: 'Outside Botswana' },
  { name: 'Meta (WhatsApp)', what: 'Delivers the WhatsApp messages StagePay sends for you, such as automatic reminders.', where: 'Outside Botswana' },
  { name: 'Upstash', what: 'Short-lived counts of requests per internet address, to stop abuse.', where: 'Outside Botswana' },
  { name: 'Have I Been Pwned', what: 'Checks whether a new password has appeared in a data breach. Only the first 5 characters of a scrambled copy of the password are sent, never the password.', where: 'Outside Botswana' },
]

export default function PrivacyPage() {
  // Whoever takes plan payments (lib/billing/provider.ts) is named here too.
  const pay = activeProvider()
  const services = [
    ...SERVICES,
    { name: pay.name, what: 'Takes your plan payment on its own secure page. It handles your card or bank details; we never see them.', where: pay.where },
  ]
  return (
    <LegalShell current="/privacy">
        <h1>Privacy notice</h1>
        <p className="updated">Last updated {UPDATED}</p>
        <p className="lead">
          StagePay helps businesses in Botswana send invoices and get paid. This page explains what we collect,
          why, who else receives it, and how to have it changed or removed. We don&apos;t sell personal information,
          and we don&apos;t use it for advertising.
        </p>

        <h2>Who we are</h2>
        <p>
          StagePay is built and run in Botswana. For anything about your information, email{' '}
          <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a> or WhatsApp{' '}
          <a href={`https://wa.me/267${CONTACT.whatsapp}`} target="_blank" rel="noopener noreferrer">{CONTACT.whatsapp}</a>.
        </p>

        <h2>What we collect</h2>
        <p><b>When you join the waitlist:</b> your name, WhatsApp number, type of business, town, how you invoice today,
          your answer about the price, and, if you give them, your email and a note. We also note which link brought
          you to us and who referred you, if anyone did.</p>
        <p><b>When you have an account:</b> your name, email and password (stored scrambled, never readable by us), and the
          business details you add: business name, phone, address, VAT number, logo, and the bank or mobile money
          details you want printed on your invoices.</p>
        <p><b>If you verify your business:</b> to send from StagePay&apos;s WhatsApp number, a business sends its CIPA
          certificate and registration number, with the name and role of the person sending it. A tutor who isn&apos;t
          registered sends their full name, Omang number and a photo of their Omang instead. We use these only to check
          who you are and to protect your clients from fake invoices. We delete an Omang photo as soon as we have
          checked it and keep only the last 4 digits of the number.</p>
        <p><b>Your clients&apos; details:</b> the names, phone numbers, email addresses and invoice details you enter.
          You decide what to enter. We use it only to make, send and follow up your invoices for you.</p>
        <p><b>When a client opens an invoice link:</b> if they press &ldquo;I&apos;ve paid&rdquo;, the payment reference
          they type in. Clients don&apos;t need an account.</p>
        <p><b>Plans and payments:</b> your plan, when it ends, and {pay.name}&apos;s reference for each payment.
          You pay on {pay.name}&apos;s own page. We never see or store card numbers or mobile money PINs.</p>
        <p><b>Technical details:</b> your internet address, browser and device type, the pages you use, and error reports.</p>

        <h2>Why we use it, and what allows us to</h2>
        <p>The law only lets us use personal information for a reason it accepts. Ours are these:</p>
        <ul>
          <li><b>To run your account and do what you ask:</b> make invoices, send them by WhatsApp or email, and send
            reminders. <i>Allowed because</i> it is what you signed up for under our{' '}
            <Link href="/terms">Terms of service</Link>.</li>
          <li><b>To tell you about your account:</b> sign-in emails, password resets, a payment claimed by a client,
            and plan endings. <i>Allowed because</i> the service can&apos;t work without them.</li>
          <li><b>To check who you are</b> before you send from StagePay&apos;s WhatsApp number. <i>Allowed because</i> you
            ask us to, and it protects your clients from fake invoices.</li>
          <li><b>To message people on the waitlist</b> on WhatsApp about the launch. <i>Allowed because</i> they ticked
            the box to agree. They can take that back at any time.</li>
          <li><b>To keep StagePay safe and working:</b> stopping abuse, finding and fixing errors. <i>Allowed
            because</i> it is needed to protect you, your clients and us, and some of it is required by law.</li>
          <li><b>To understand how the website is used,</b> so we can improve it. <i>Allowed because</i> it helps us
            improve StagePay, and we only count visits: we don&apos;t follow anyone across other sites.</li>
        </ul>
        <p><b>Your clients&apos; details</b> are different. You decide what to enter and why, and we use them only for
          you, on your instructions. The <Link href="/terms#your-clients">Terms of service</Link> set out how we look
          after them for you.</p>

        <h2>Who else receives it</h2>
        <p>We use these services to run StagePay. Each one receives only what it needs for its job.</p>
        <div className="card">
          {services.map(s => (
            <div className="svc" key={s.name}>
              <b>{s.name}</b>
              <span>{s.what}<small>Where: {s.where}</small></span>
            </div>
          ))}
        </div>
        <p>We may also share information if the law requires it.</p>

        <h2>Information stored outside Botswana</h2>
        <p>Some of these services store or handle information outside Botswana, as listed above. We choose services that
          protect information with encryption and access controls.</p>

        <h2>Cookies and your browser</h2>
        <ul>
          <li><b>Sign-in cookies</b> keep you signed in. StagePay can&apos;t work without them. We don&apos;t use
            advertising or tracking cookies.</li>
          <li><b>Saved in your browser:</b> your light or dark theme, and an invoice you started but haven&apos;t saved yet,
            so you don&apos;t lose it. These never leave your device.</li>
        </ul>

        <h2>How long we keep it</h2>
        <ul>
          <li>Account information, for as long as you have an account.</li>
          <li>A client you delete can be restored for 90 days, and is then removed for good. Invoices you already
            sent keep the client&apos;s name and contact details, as your record of what you billed.</li>
          <li>Waitlist details, until launch and for as long as you stay on our list. Ask and we&apos;ll remove you.</li>
          <li>Error reports and visit counts are kept for a limited time by Sentry and Vercel, then deleted.</li>
          <li>A record of changes to your account (what was changed, and when) is kept for 180 days, so we can
            look into misuse and put things back. It is then deleted.</li>
        </ul>

        <h2>Your choices</h2>
        <p>You can ask us to show you the information we hold about you, correct it, or delete it, and you can ask us to
          stop sending you messages. Email <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a> and we&apos;ll reply
          within 14 days. To close your account and delete its information, email us from the address you signed up with. We delete it
          within 30 days, apart from anything the law requires us to keep.</p>
        <p>If you&apos;re a client of a business that uses StagePay, that business decides what is on your invoice. Ask them
          first; we&apos;ll help them with your request.</p>

        <h2>Messages we send</h2>
        <p>Invoices, reminders, and sign-in and plan emails are part of the service, not marketing. We only send
          launch news to people who agreed to it. To stop launch news, reply &ldquo;STOP&rdquo; on WhatsApp or
          email us.</p>

        <h2>Keeping it safe</h2>
        <p>Information travels encrypted. Each account can only reach its own records, invoice links are long random
          codes that can&apos;t be guessed, and you can turn on two-step sign-in in Settings.</p>

        <h2>Changes to this notice</h2>
        <p>When we change this notice, we update the date at the top. If a change affects how we use your information,
          we&apos;ll tell account holders by email first.</p>

        <p className="note">StagePay is for businesses and is not for use by anyone under 18.</p>
    </LegalShell>
  )
}

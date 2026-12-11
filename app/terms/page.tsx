import type { Metadata } from 'next'
import Link from 'next/link'
import { LegalShell, LEGAL_CONTACT as CONTACT } from '@/components/legal/LegalShell'
import { FREE_MONTHLY_LIMIT, PERIODS, TEAM_SEATS } from '@/lib/plans'

export const metadata: Metadata = {
  title: 'Terms of service — StagePay',
  description: 'The agreement between StagePay and the businesses that use it: plans and payments, your clients’ information, and what each side is responsible for.',
}

const UPDATED = '11 December 2026'

// Fill these in once CIPA registration is through (docs/POST-REGISTRATION-CHECKLIST.md).
// Until then the page names "StagePay" alone.
const COMPANY: string | null = null          // e.g. 'StagePay (Pty) Ltd'
const COMPANY_NUMBER: string | null = null   // CIPA registration number

const discounts = PERIODS.filter(p => p.off > 0).map(p => `${p.label.toLowerCase()} (${p.off}% off)`).join(' or ')

export default function TermsPage() {
  const us = COMPANY ?? 'StagePay'
  return (
    <LegalShell current="/terms">
      <h1>Terms of service</h1>
      <p className="updated">Last updated {UPDATED}</p>
      <p className="lead">
        These terms are the agreement between you and {us} when you use StagePay. By creating an account you agree
        to them. They sit alongside our <Link href="/privacy">Privacy notice</Link>, which explains how we handle
        personal information.
      </p>

      <h2>1. Who we are</h2>
      <p>
        {COMPANY
          ? <>StagePay is run by {COMPANY}{COMPANY_NUMBER ? `, registered in Botswana under number ${COMPANY_NUMBER}` : ', in Botswana'}.</>
          : <>StagePay is built and run in Botswana.</>}
        You can reach us by email at <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a> or on WhatsApp at{' '}
        <a href={`https://wa.me/267${CONTACT.whatsapp}`} target="_blank" rel="noopener noreferrer">{CONTACT.whatsapp}</a>.
      </p>

      <h2>2. Who can use StagePay</h2>
      <ul>
        <li>StagePay is for running a business. You must be 18 or older, and if you sign up for a business, you must
          be allowed to act for it.</li>
        <li>Give us true details, and keep your password and sign-in codes to yourself. You are responsible for what
          happens in your account, including what the people you add to a team account do.</li>
        <li>Tell us straight away if you think someone else has got into your account.</li>
      </ul>

      <h2>3. Your invoices and receipts</h2>
      <p>StagePay is a tool for making and sending invoices. It is not an accountant or a tax adviser. You are
        responsible for:</p>
      <ul>
        <li>what your invoices and receipts say: the amounts, the work billed, and the payment details printed on them;</li>
        <li>charging VAT only if you are registered for it, and showing your VAT number when you do;</li>
        <li>your own tax returns and business records. Keep your own copies; the Reports page can export them.</li>
      </ul>
      <p>To protect clients from fraud, an invoice can&apos;t be changed once it has been sent. Fix a mistake by
        cancelling it and sending a new one.</p>

      <h2>4. Sending to your clients</h2>
      <ul>
        <li>Only send invoices, receipts and reminders to people you actually do business with. StagePay is not for
          advertising or bulk marketing.</li>
        <li>Messages sent on WhatsApp also follow Meta&apos;s WhatsApp rules. We don&apos;t control whether WhatsApp,
          an email provider or a phone network delivers a message, so we can&apos;t promise that every message
          arrives.</li>
        <li>To send from StagePay&apos;s own WhatsApp number you first verify your business, with a CIPA certificate
          or, for a tutor who isn&apos;t registered, an Omang. We may refuse or remove verification if the details
          don&apos;t check out.</li>
      </ul>

      <h2>5. What you must not do</h2>
      <ul>
        <li>Send fake invoices, ask for money you are not owed, or pretend to be another business or person.</li>
        <li>Use StagePay for anything illegal, or to harass or spam anyone.</li>
        <li>Try to get into other people&apos;s accounts or our systems, overload the service, or copy it by
          automated means.</li>
      </ul>
      <p>If you do, we can stop messages, suspend your account or close it. Where we can, we&apos;ll tell you why
        first and give you a chance to explain. Where clients may be at risk, we act first.</p>

      <h2 id="your-clients">6. Your clients&apos; information</h2>
      <p>The details you enter about your clients belong to you. For that information you decide what is collected
        and why, and we handle it for you. We promise to:</p>
      <ul>
        <li>use it only to provide StagePay to you, on your instructions, and never sell it or use it for advertising;</li>
        <li>make sure the people and services who handle it keep it confidential;</li>
        <li>keep it secure, as described in the <Link href="/privacy">Privacy notice</Link>;</li>
        <li>use only the outside services listed in the Privacy notice, hold them to the same standard, and update that
          list before adding a new one;</li>
        <li>help you answer a client who asks to see, correct or delete their information;</li>
        <li>tell you without delay if we find that your clients&apos; information has been lost, stolen or seen by
          someone who shouldn&apos;t have it;</li>
        <li>delete it when your account closes, as set out in section 10.</li>
      </ul>
      <p>In return, you must have a fair reason to hold each client&apos;s details, and tell clients that you use
        StagePay to invoice them if they ask.</p>

      <h2>7. Plans and payments</h2>
      <ul>
        <li><b>Free</b> lets you make up to {FREE_MONTHLY_LIMIT} invoices a month. <b>Pro</b> and <b>Business</b> are
          paid plans. Business adds a team account for up to {TEAM_SEATS} people and sending a whole class on
          WhatsApp in one tap. The current prices are shown in Settings before you pay.</li>
        <li>You pay in advance, monthly or for a longer period at a discount ({discounts}), through our payment
          provider&apos;s own secure page.</li>
        <li><b>Plans don&apos;t renew by themselves.</b> We remind you before your plan ends. If you don&apos;t pay
          again, your account moves to Free. Nothing is deleted: your invoices and clients stay.</li>
        <li>Offers such as a free month of Pro last for the time stated, then the account moves to Free unless you pay.</li>
        <li><b>Refunds.</b> You can stop using a paid plan at any time, but we don&apos;t refund time you have
          already paid for and not used. We will refund you if we charged you by mistake, if we close StagePay
          before your paid time is up (for the full months left), or where the law gives you a right to one.</li>
        <li>If we change prices, the new price applies only from your next payment, and we&apos;ll show it to you
          before you pay.</li>
      </ul>

      <h2>8. Who owns what</h2>
      <ul>
        <li><b>Yours:</b> your business name, logo, signature, invoices and everything else you put in. You let us
          store, copy and display it only as needed to run StagePay for you.</li>
        <li><b>Ours:</b> the StagePay name, logo, design and software. You may use StagePay, but not copy, resell or
          rebuild it. StagePay is built with open-source software, listed on the{' '}
          <Link href="/licences">Open-source licences</Link> page.</li>
        <li>If you send us ideas or feedback, we may use them without owing you anything.</li>
      </ul>

      <h2>9. Keeping StagePay running</h2>
      <p>We work to keep StagePay available and your information safe, but we can&apos;t promise it will never be
        interrupted. We may pause it for maintenance or in an emergency, and we may change or remove features. If we
        remove something a paid plan depends on, we&apos;ll tell you first.</p>

      <h2>10. Closing your account</h2>
      <ul>
        <li>You can close your account at any time by emailing us from the address you signed up with. Download
          anything you want to keep first.</li>
        <li>We delete your account&apos;s information, including your clients&apos; details, within 30 days of
          closing it, apart from anything the law requires us to keep.</li>
        <li>We may close an account that breaks these terms (section 5), or a Free account that hasn&apos;t been used
          for over a year, after warning you by email.</li>
      </ul>

      <h2>11. Limits on our responsibility</h2>
      <ul>
        <li>We are not responsible for whether your clients pay you, for mistakes in what you put on an invoice, or
          for messages that WhatsApp, an email provider or a phone network fails to deliver.</li>
        <li>We are not responsible for indirect losses, such as lost profit or lost business.</li>
        <li>If we are responsible for a loss, the most we will pay is what you paid us in the 12 months before it
          happened.</li>
        <li>Nothing in these terms takes away rights the law of Botswana gives you that can&apos;t be taken away,
          or limits our responsibility where the law doesn&apos;t allow it, such as for fraud.</li>
      </ul>

      <h2>12. Changes to these terms</h2>
      <p>We may update these terms as StagePay changes. If a change matters to you, we&apos;ll email account holders
        at least 14 days before it takes effect. If you don&apos;t agree, you can close your account before then.
        Using StagePay after that date means you accept the new terms.</p>

      <h2>13. The law that applies</h2>
      <p>These terms are governed by the law of Botswana, and disputes go to the courts of Botswana. Before going to
        court, please contact us. Most problems can be sorted out by talking.</p>
    </LegalShell>
  )
}

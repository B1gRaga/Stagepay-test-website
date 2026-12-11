import Link from 'next/link'
import { LogoFull } from '@/components/Logo'

// The page frame shared by /privacy, /terms and /licences.
export const LEGAL_CONTACT = { whatsapp: '73998627', email: 'getstagepay@gmail.com' }

const CSS = `
.pv{--ink:#1F2A44;--amber:#F2A900;--paper:#FAF7F0;--paper-2:#F1ECE1;--white:#FFFFFF;--muted:#5B6475;--line:#E4DDCF;
  background:var(--paper);color:var(--ink);font-family:var(--font-manrope),'Segoe UI',Arial,sans-serif;font-size:17px;line-height:1.6;min-height:100vh;-webkit-font-smoothing:antialiased}
.pv *{box-sizing:border-box}
.pv a{color:inherit;font-weight:700}
.pv :focus-visible{outline:3px solid var(--amber);outline-offset:3px;border-radius:6px}
.pv-top{border-bottom:1px solid var(--line);padding:0 16px}
.pv-top div{max-width:760px;margin-inline:auto;height:64px;display:flex;align-items:center;justify-content:space-between;gap:16px}
.pv-top svg{height:28px;width:auto;display:block}
.pv-top a.back{font-size:15px;font-weight:600;text-decoration:none;color:var(--muted)}
.pv main{max-width:760px;margin-inline:auto;padding:48px 16px 56px}
.pv h1{font-size:clamp(32px,6vw,44px);font-weight:800;letter-spacing:-.02em;line-height:1.1;margin:0}
.pv .updated{color:var(--muted);font-size:15px;margin:10px 0 0}
.pv .lead{font-size:19px;margin:24px 0 0;max-width:62ch}
.pv h2{font-size:22px;font-weight:800;letter-spacing:-.01em;margin:44px 0 10px}
.pv p,.pv ul{margin:10px 0 0}
.pv ul{padding-left:22px}
.pv li{margin-top:6px}
.pv .card{background:var(--white);border:1px solid var(--line);border-radius:16px;padding:6px 18px;margin-top:14px}
.pv .svc{display:grid;grid-template-columns:150px minmax(0,1fr);gap:4px 16px;padding:14px 0;border-top:1px solid var(--line)}
.pv .svc:first-child{border-top:0}
.pv .svc b{font-size:16px}
.pv .svc span{font-size:15px}
.pv .svc small{display:block;color:var(--muted);font-size:14px;margin-top:2px}
.pv .note{background:var(--paper-2);border-radius:12px;padding:14px 16px;font-size:15px;margin-top:14px}
.pv-foot{border-top:1px solid var(--line);padding:0 16px}
.pv-foot nav{max-width:760px;margin-inline:auto;display:flex;flex-wrap:wrap;gap:4px 24px;padding:16px 0 40px;font-size:15px}
.pv-foot a{color:var(--muted);font-weight:600;min-height:44px;display:inline-flex;align-items:center}
.pv-foot a[aria-current]{color:var(--ink)}
@media (max-width:560px){.pv .svc{grid-template-columns:1fr}}
`

const PAGES = [
  { href: '/terms', label: 'Terms of service' },
  { href: '/privacy', label: 'Privacy notice' },
  { href: '/licences', label: 'Open-source licences' },
]

export function LegalShell({ current, children }: { current: string; children: React.ReactNode }) {
  return (
    <div className="pv">
      <style>{CSS}</style>
      <header className="pv-top">
        <div>
          <Link href="/" aria-label="StagePay home"><LogoFull /></Link>
          <Link href="/" className="back">Back to StagePay</Link>
        </div>
      </header>
      <main>{children}</main>
      <footer className="pv-foot">
        <nav aria-label="Legal">
          {PAGES.map(p => (
            <Link key={p.href} href={p.href} aria-current={p.href === current ? 'page' : undefined}>{p.label}</Link>
          ))}
        </nav>
      </footer>
    </div>
  )
}

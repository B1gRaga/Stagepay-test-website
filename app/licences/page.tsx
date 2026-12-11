import type { Metadata } from 'next'
import { LegalShell } from '@/components/legal/LegalShell'
import packages from '@/lib/legal/licences.json'

export const metadata: Metadata = {
  title: 'Open-source licences — StagePay',
  description: 'The open-source software StagePay is built with, and the licence each one is shared under.',
}

// lib/legal/licences.json and public/licences.txt come from
// `node scripts/gen-licences.mjs`. Run it again after changing dependencies.
const CSS = `
.pv .lc-sum{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;padding:0;list-style:none}
.pv .lc-sum li{margin:0;background:var(--white);border:1px solid var(--line);border-radius:999px;padding:4px 12px;font-size:14px}
.pv .lc-list{columns:2 260px;column-gap:24px;margin-top:14px;padding:0;list-style:none;font-size:15px}
.pv .lc-list li{break-inside:avoid;margin:0;padding:8px 0;border-top:1px solid var(--line)}
.pv .lc-list a{font-weight:600}
.pv .lc-list small{display:block;color:var(--muted);font-size:13px}
`

export default function LicencesPage() {
  const counts = new Map<string, number>()
  for (const p of packages) counts.set(p.licence, (counts.get(p.licence) ?? 0) + 1)
  const summary = [...counts].sort((a, b) => b[1] - a[1])

  return (
    <LegalShell current="/licences">
      <style>{CSS}</style>
      <h1>Open-source licences</h1>
      <p className="lead">
        StagePay is built with open-source software. We thank the people who make it. These are the {packages.length}{' '}
        packages that ship with StagePay, and the licence each is shared under.
      </p>
      <p>
        The full text of every licence, with each author&apos;s copyright notice, is in{' '}
        <a href="/licences.txt">one text file</a>.
      </p>

      <h2>Licences used</h2>
      <ul className="lc-sum">
        {summary.map(([licence, n]) => <li key={licence}>{licence}: {n}</li>)}
      </ul>

      <h2>Packages</h2>
      <ul className="lc-list">
        {packages.map(p => (
          <li key={`${p.name}@${p.version}`}>
            {p.url
              ? <a href={p.url} target="_blank" rel="noopener noreferrer">{p.name}</a>
              : <b>{p.name}</b>}
            <small>{p.version ? `${p.version} · ` : ''}{p.licence}</small>
          </li>
        ))}
      </ul>
    </LegalShell>
  )
}

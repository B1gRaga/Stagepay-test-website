// Lists every open-source package that ships with StagePay (production
// dependencies only, and everything they pull in), with its licence.
//
//   node scripts/gen-licences.mjs
//
// Writes:
//   lib/legal/licences.json  read by app/licences/page.tsx
//   public/licences.txt      the full licence text of every package
//
// Run it again after adding, removing or upgrading a dependency.
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

// `npm ls` exits non-zero on harmless peer warnings, so keep its output anyway.
let raw
try {
  raw = execSync('npm ls --omit=dev --all --json --long', { cwd: root, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }).toString()
} catch (e) {
  raw = e.stdout.toString()
}
const tree = JSON.parse(raw)

const found = new Map()
;(function walk(deps) {
  for (const [name, d] of Object.entries(deps ?? {})) {
    if (!d.version || !d.path) continue
    // Platform builds of a tool (e.g. @sentry/cli-win32-x64) differ per machine; skip them so the list is the same everywhere.
    if (/-(win32|darwin|linux|freebsd|android)-/.test(name)) continue
    const key = `${name}@${d.version}`
    if (found.has(key)) continue
    found.set(key, { name, version: d.version, path: d.path })
    walk(d.dependencies)
  }
})(tree.dependencies)

function licenceOf(pkg) {
  const l = pkg.license ?? pkg.licenses
  if (!l) return 'UNKNOWN'
  if (typeof l === 'string') return l
  if (Array.isArray(l)) return l.map(x => x.type ?? x).join(' OR ')
  return l.type ?? 'UNKNOWN'
}

function repoUrl(pkg) {
  let r = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url
  if (!r) return pkg.homepage ?? null
  r = r.replace(/^git\+/, '').replace(/\.git$/, '').replace(/^git:\/\//, 'https://').replace(/^ssh:\/\/git@/, 'https://')
  if (/^[\w.-]+\/[\w.-]+$/.test(r)) r = `https://github.com/${r}`
  if (r.startsWith('github:')) r = `https://github.com/${r.slice(7)}`
  return r.startsWith('http') ? r : (pkg.homepage ?? null)
}

function licenceText(dir) {
  const file = readdirSync(dir).find(f => /^(licen[cs]e|copying|notice)(\.|$|-)/i.test(f))
  return file ? readFileSync(join(dir, file), 'utf8').trim() : null
}

const packages = []
const texts = []
for (const { name, version, path } of [...found.values()].sort((a, b) => a.name.localeCompare(b.name))) {
  const pkg = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'))
  const text = licenceText(path)
  let licence = licenceOf(pkg)
  // Some packages only say it in the licence file.
  if (licence === 'UNKNOWN' && /^\s*(The )?MIT License/i.test(text ?? '')) licence = 'MIT'
  packages.push({ name, version, licence, url: repoUrl(pkg) })
  texts.push(`${'='.repeat(72)}\n${name} ${version} (${licence})\n${'='.repeat(72)}\n\n${text ?? `Licensed under ${licence}. No licence file was included in the package.`}\n`)
}

// Not an npm package, but shipped with every page.
const font = { name: 'Manrope (font)', version: '', licence: 'OFL-1.1', url: 'https://github.com/sharanda/manrope' }
packages.push(font)
texts.push(`${'='.repeat(72)}\nManrope font (OFL-1.1)\n${'='.repeat(72)}\n\nCopyright 2018 The Manrope Project Authors (https://github.com/sharanda/manrope)\nThis Font Software is licensed under the SIL Open Font License, Version 1.1.\nhttps://openfontlicense.org\n`)

mkdirSync(join(root, 'lib/legal'), { recursive: true })
writeFileSync(join(root, 'lib/legal/licences.json'), JSON.stringify(packages, null, 2) + '\n')
writeFileSync(join(root, 'public/licences.txt'),
  `Open-source software used in StagePay\nGenerated ${new Date().toISOString().slice(0, 10)} by scripts/gen-licences.mjs\n\n` + texts.join('\n'))

const unknown = packages.filter(p => p.licence === 'UNKNOWN')
const byLicence = {}
for (const p of packages) byLicence[p.licence] = (byLicence[p.licence] ?? 0) + 1
console.log(`${packages.length} packages`, byLicence)
if (unknown.length) console.warn('No licence declared:', unknown.map(p => p.name).join(', '))
if (!existsSync(join(root, 'public/licences.txt'))) process.exit(1)

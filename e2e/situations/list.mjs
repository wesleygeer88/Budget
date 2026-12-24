// Writes docs/situations.md from the situations in this folder:  node e2e/situations/list.mjs
// The "First time" column says how each one went the first time it was tried, on the app as it was then. It's kept
// from the list itself; for new ones pass the results as JSON: { "B35": true, "B36": false }.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const here = import.meta.dirname
const OUT = `${here}/../../docs/situations.md`
const SECTIONS = [
  ['budget', 'Budget'],
  ['tasks', 'Tasks'],
  ['routines', 'Routines'],
  ['house', 'House'],
  ['together', 'The whole app'],
]
const WHERE = { both: 'computer and phone', computer: 'computer', phone: 'phone' }

const first = {}
if (existsSync(OUT))
  for (const m of readFileSync(OUT, 'utf8').matchAll(/^\| ([A-Z]\d+) \|.*\| (works|failed|new) \| [^|]+ \|$/gm)) first[m[1]] = m[2]
if (process.argv[2]) for (const [n, ok] of Object.entries(JSON.parse(readFileSync(process.argv[2], 'utf8')))) first[n] = ok ? 'works' : 'failed'

const notYet = new Set([...readFileSync(`${here}/not-yet.ts`, 'utf8').matchAll(/'([A-Z]\d+)'/g)].map((m) => m[1]))
const parts = []
const count = { all: 0, tried: 0, first: 0, now: 0 }
for (const [file, title] of SECTIONS) {
  const src = readFileSync(`${here}/${file}.e2e.ts`, 'utf8')
  const rows = [...src.matchAll(/^situation\('([A-Z]\d+)', (['"`])(.*?)\2, '(both|computer|phone)'/gm)]
  parts.push(`\n## ${title}\n\n| # | Situation | Where | First time | Now |\n|---|---|---|---|---|`)
  for (const [, n, , text, where] of rows) {
    const was = first[n] ?? 'new'
    const now = notYet.has(n) ? 'not yet' : 'works'
    count.all++
    if (was !== 'new') count.tried++
    if (was === 'works') count.first++
    if (now === 'works') count.now++
    parts.push(`| ${n} | ${text.replace(/\\(['"`])/g, '$1').replace(/\|/g, '\\|')} | ${WHERE[where]} | ${was} | ${now} |`)
  }
}
writeFileSync(
  OUT,
  `# Real-life situations

Things W and Allie would really do in the app, each one an automatic browser check with made-up data (\`e2e/situations/\`).
**${count.all} situations: ${count.now} work now. ${count.tried} of them were tried on the app as it was, and ${count.first} of those worked.**

"First time" is how it went on the app as it was when the situation was written ("new" came with the change that made it
work). "Not yet" is a bug to fix or a feature to build (\`e2e/situations/not-yet.ts\`); everything marked "works" is checked again on
every pull request.
This file is written by \`node e2e/situations/list.mjs\`; run it after adding a situation or changing \`not-yet.ts\`.
${parts.join('\n')}
`,
)
console.log(`${count.all} situations, ${count.now} work now; ${count.tried} tried on the app as it was, ${count.first} worked`)

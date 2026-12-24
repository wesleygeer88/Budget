// Wait until an address answers (the first copy of the app has built it), then exit.
const url = process.argv[2]
for (let i = 0; i < 360; i++) {
  if (await fetch(url).then((r) => r.ok, () => false)) process.exit(0)
  await new Promise((r) => setTimeout(r, 500))
}
console.error(`${url} never answered`)
process.exit(1)

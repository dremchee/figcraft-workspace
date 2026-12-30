// One short-lived process per render. Never open the server data directory for writing.
const { readFileSync } = require('node:fs')
const engine = require('./thumbnails/engine.js')
const [id, revision] = process.argv.slice(2)
if (!/^[a-f0-9]{16}$/.test(id)) throw Error('Invalid document ID')
const dir = '/state/figcraft/files/' + id + '/'
const log = readFileSync(dir + 'log.bin')
if (revision === undefined) {
  process.stdout.write(String(engine.journal_revision(log)))
} else {
  const snapshot = readFileSync(dir + 'snapshot.bin')
  process.stdout.write(engine.thumbnail(snapshot, log, BigInt(revision)))
}

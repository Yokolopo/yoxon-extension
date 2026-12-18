import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve, relative, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = (file) => {
  const path = resolve(root, file)
  const rel = relative(root, path)
  assert.ok(rel && !rel.startsWith('..') && !isAbsolute(rel), 'Runtime path must stay within extension')
  return readFileSync(path)
}
const manifest = JSON.parse(read('manifest.json'))
assert.equal(manifest.manifest_version, 3)
assert.match(manifest.version, /^\d+(\.\d+){0,3}$/)
assert.deepEqual(manifest.host_permissions, ['https://www.linkedin.com/*'])
assert.equal(manifest.background, undefined, 'Background service worker requires review')
assert.deepEqual(manifest.permissions ?? [], [], 'New permissions require review')
const runtime = new Set(['manifest.json'])
const scripts = new Set()
for (const entry of manifest.content_scripts) {
  for (const file of entry.js ?? []) { scripts.add(file); runtime.add(file) }
  for (const file of entry.css ?? []) { read(file); runtime.add(file) }
}
const popup = manifest.action.default_popup
runtime.add(popup)
const html = read(popup).toString('utf8')
for (const [, src] of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)) {
  scripts.add(src); runtime.add(src)
}
for (const file of scripts) {
  read(file)
  execFileSync(process.execPath, ['--check', resolve(root, file)], { stdio: 'inherit' })
}
for (const iconMap of [manifest.icons, manifest.action.default_icon]) {
  for (const [size, file] of Object.entries(iconMap)) {
    const buf = read(file)
    assert.ok(buf.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])), file + ' is not a PNG')
    assert.equal(buf.toString('ascii', 12, 16), 'IHDR')
    assert.equal(buf.readUInt32BE(16), Number(size), file + ' width')
    assert.equal(buf.readUInt32BE(20), Number(size), file + ' height')
    runtime.add(file)
  }
}
console.log('PASS: Manifest V3, permission baseline, JavaScript syntax and PNG icon dimensions')
console.log('Store runtime allowlist:\n' + [...runtime].sort().join('\n'))

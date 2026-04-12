import { cpSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const root = process.cwd()
const sourceManifest = resolve(root, 'manifest.json')
const sourceIcons = resolve(root, 'public/icons')
const distManifest = resolve(root, 'dist/manifest.json')
const distIcons = resolve(root, 'dist/icons')

cpSync(sourceManifest, distManifest)

if (existsSync(sourceIcons)) {
  cpSync(sourceIcons, distIcons, { recursive: true })
}

console.log('Copied extension manifest and static assets to dist.')

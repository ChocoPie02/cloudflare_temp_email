// Write a Wrangler config that deploys ./dist as a static-assets-only Worker.
// Usage: node scripts/write-assets-worker-config.mjs <worker-name> <output-file>
import { writeFileSync } from 'node:fs'

const [name, output = 'wrangler.assets-worker.json'] = process.argv.slice(2)
if (!name) {
  console.error('Usage: write-assets-worker-config.mjs <worker-name> [output-file]')
  process.exit(1)
}

const config = {
  name,
  compatibility_date: '2026-08-13',
  // No routes: custom domains and routes set in the dashboard are kept.
  assets: {
    directory: './dist',
    html_handling: 'auto-trailing-slash',
    // The app uses client-side routing, so unknown paths serve index.html.
    not_found_handling: 'single-page-application',
  },
}

writeFileSync(output, `${JSON.stringify(config, null, 2)}\n`)
console.log(`Wrote ${output} for Worker "${name}"`)

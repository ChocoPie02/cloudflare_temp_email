// Write the OpenAPI document to docs/openapi/openapi.json.
// Usage (from worker/): node scripts/gen-openapi.mjs [server-url]
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildOpenApiSpec } from '../src/openapi/spec.ts';
import { CONSTANTS } from '../src/constants.ts';

const serverUrl = process.argv[2] || 'https://temp-email-api.example.com';
const target = fileURLToPath(new URL('../../docs/openapi/openapi.json', import.meta.url));
writeFileSync(target, JSON.stringify(buildOpenApiSpec(serverUrl, CONSTANTS.VERSION), null, 2) + '\n');
console.log(`OpenAPI document written to ${target}`);

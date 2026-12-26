// Write the OpenAPI document to docs/openapi/openapi.json.
// Usage (from worker/): node scripts/gen-openapi.mjs [server-url]
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// the spec is split over several TypeScript modules: bundle them with the
// esbuild that wrangler ships, then import the result
const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve('wrangler/package.json'))('esbuild');
const { outputFiles } = await esbuild.build({
    stdin: {
        contents: "export { buildOpenApiSpec } from './src/openapi/spec.ts'; export { CONSTANTS } from './src/constants.ts';",
        resolveDir: fileURLToPath(new URL('..', import.meta.url)),
        loader: 'ts',
    },
    bundle: true, format: 'esm', platform: 'neutral', write: false, logLevel: 'error',
});
const { buildOpenApiSpec, CONSTANTS } = await import(
    `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`
);

const serverUrl = process.argv[2] || 'https://temp-email-api.example.com';
const target = fileURLToPath(new URL('../../docs/openapi/openapi.json', import.meta.url));
writeFileSync(target, JSON.stringify(buildOpenApiSpec(serverUrl, CONSTANTS.VERSION), null, 2) + '\n');
console.log(`OpenAPI document written to ${target}`);

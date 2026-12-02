#!/usr/bin/env node
// Serve the built Pages site: `node tools/serve-pages.mjs [port=4782]` (root out/pages, mounted at / like a user-site; project path is relative anyway).
import { startStatic, REPO_ROOT } from './serve.mjs';
import { join } from 'node:path';
const port = Number(process.argv[2] ?? 4782);
const s = await startStatic({ root: join(REPO_ROOT, 'out/pages'), port, host: process.env.SERVE_HOST || '127.0.0.1', quiet: false });
console.log(`pages preview: http://127.0.0.1:${s.port}/`);

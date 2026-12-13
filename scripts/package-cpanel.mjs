import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const releaseRoot = path.join(root, 'release', 'cpanel');
const version = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8')).version;
// These packages are bundled into the browser build and are never imported by
// the Node/MySQL API. Keeping them out of the API package prevents cPanel from
// installing onnxruntime-node and its large CUDA runtime during npm install.
const API_DEPENDENCIES = new Set([
  'bcryptjs', 'cors', 'dotenv', 'express', 'jsonwebtoken', 'mysql2', 'nodemailer', 'stripe',
]);
const apiUrl = process.env.CPANEL_API_URL || process.argv.find(value => value.startsWith('--api-url='))?.slice('--api-url='.length) || 'https://api.shema.jjmgloballtd.com';
const webUrl = process.env.CPANEL_WEB_URL || process.argv.find(value => value.startsWith('--web-url='))?.slice('--web-url='.length) || 'https://shema.jjmgloballtd.com';

function run(command, args, env = process.env, cwd = root) {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit', shell: command.endsWith('.cmd') });
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed with exit code ${result.status}`);
}

async function copy(source, destination) {
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.cp(source, destination, { recursive: true, force: true });
}

async function zip(source, destination) {
  await fs.mkdir(path.dirname(destination), { recursive: true });
  if (process.platform === 'win32') {
    run('powershell', ['-NoProfile', '-Command', `Compress-Archive -Path '${source.replaceAll("'", "''")}\\*' -DestinationPath '${destination.replaceAll("'", "''")}' -Force`]);
  } else {
    run('zip', ['-qr', destination, '.'], { ...process.env, _SHEMA_ZIP_SOURCE: source });
  }
}

async function checksum(file) {
  const hash = crypto.createHash('sha256');
  hash.update(await fs.readFile(file));
  return hash.digest('hex');
}

function cPanelSql(source) {
  const withoutDatabaseSelection = source.replace(/^\s*CREATE DATABASE[^;]*;\s*USE\s+[^;]+;\s*/i, '');
  return `-- Shema production database baseline for phpMyAdmin\n-- Import this file after selecting the cPanel database jjmgscmu_shema.\n-- This file contains no destructive table operations, demo users, or development credentials.\n\n${withoutDatabaseSelection}`;
}

await fs.rm(releaseRoot, { recursive: true, force: true });
await fs.mkdir(releaseRoot, { recursive: true });
console.log(`Preparing Shema cPanel GUI release ${version} for ${apiUrl}`);

run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], { ...process.env, VITE_API_URL: `${apiUrl.replace(/\/$/, '')}/api`, VITE_APP_URL: webUrl });
if (process.env.CPANEL_SKIP_TESTS !== '1') run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'test:api'], { ...process.env, PORT: '', API_PORT: '4010', API_BASE_URL: 'http://127.0.0.1:4010' });
run(process.execPath, ['--check', 'server/index.mjs']);
run(process.execPath, ['--check', 'server.js']);

const stage = path.join(releaseRoot, 'stage');
const webStage = path.join(stage, 'frontend');
const apiStage = path.join(stage, 'backend');
const dbStage = path.join(stage, 'database');
const updatesStage = path.join(dbStage, 'database-updates');
const docsStage = path.join(stage, 'documentation');
await fs.mkdir(updatesStage, { recursive: true });
await fs.mkdir(webStage, { recursive: true });
await fs.mkdir(apiStage, { recursive: true });
await fs.mkdir(docsStage, { recursive: true });

await copy(path.join(root, 'dist'), webStage);
await copy(path.join(root, 'deployment', 'cpanel', 'frontend', '.htaccess'), path.join(webStage, '.htaccess'));

await copy(path.join(root, 'server.js'), path.join(apiStage, 'server.js'));
await copy(path.join(root, 'server'), path.join(apiStage, 'server'));
// The API's recurring-service route imports this shared backend utility. Keep
// only the runtime source required by the Node app; the browser source tree is
// intentionally not included in the API ZIP.
await copy(path.join(root, 'src', 'lib', 'recurrence.js'), path.join(apiStage, 'src', 'lib', 'recurrence.js'));
for (const file of ['create-superadmin.mjs', 'migrate.mjs', 'seed-mobile-demo.mjs', 'schema.mysql.sql']) {
  await fs.rm(path.join(apiStage, 'server', file), { force: true });
}
const rootPackage = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
const apiPackage = {
  ...rootPackage,
  scripts: { api: rootPackage.scripts?.api || 'node server.js' },
  dependencies: Object.fromEntries(Object.entries(rootPackage.dependencies || {}).filter(([name]) => API_DEPENDENCIES.has(name))),
};
delete apiPackage.devDependencies;
await fs.writeFile(path.join(apiStage, 'package.json'), `${JSON.stringify(apiPackage, null, 2)}\n`, 'utf8');
// Generate a lockfile from the backend-only manifest. Do not copy the browser
// application's lockfile: it would force npm to resolve Transformers.js/ONNX
// and can exceed CloudLinux's memory limit during Run NPM Install.
run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--package-lock-only', '--ignore-scripts', '--omit=dev'], { ...process.env }, apiStage);
await copy(path.join(root, 'deployment', 'cpanel', 'backend', '.env.production.example'), path.join(apiStage, '.env.example'));
await copy(path.join(root, 'deployment', 'cpanel', 'storage', '.gitkeep'), path.join(apiStage, 'storage', 'media', '.gitkeep'));

const schema = await fs.readFile(path.join(root, 'server', 'schema.mysql.sql'), 'utf8');
const sql = cPanelSql(schema);
await fs.writeFile(path.join(dbStage, 'shema-database.sql'), sql, 'utf8');
await copy(path.join(root, 'database-updates'), updatesStage);
await copy(path.join(root, 'deployment', 'cpanel', 'database', 'README.md'), path.join(dbStage, 'README.md'));

await copy(path.join(root, 'docs', 'deployment'), docsStage);
await copy(path.join(root, 'deployment', 'cpanel', 'DEPLOYMENT_MANIFEST.template.json'), path.join(stage, 'DEPLOYMENT_MANIFEST.json'));

const manifest = JSON.parse(await fs.readFile(path.join(stage, 'DEPLOYMENT_MANIFEST.json'), 'utf8'));
manifest.release = { version, generated_at: new Date().toISOString(), web_url: webUrl, api_url: apiUrl, build_runtime: process.version, target_node_runtime: '22.23.5', frontend_api_base: `${apiUrl.replace(/\/$/, '')}/api`, deployment_mode: 'cPanel GUI only' };
manifest.artifacts = { web: 'shema-web.zip', api: 'shema-api.zip', database: 'shema-database.sql', database_updates: 'database-updates/', env: '.env.example', deployment_guide: 'DEPLOYMENT_GUIDE.md', release_notes: 'RELEASE_NOTES.md' };
await fs.writeFile(path.join(stage, 'DEPLOYMENT_MANIFEST.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

const webZip = path.join(releaseRoot, 'shema-web.zip');
const apiZip = path.join(releaseRoot, 'shema-api.zip');
await zip(webStage, webZip);
await zip(apiStage, apiZip);
await fs.copyFile(path.join(dbStage, 'shema-database.sql'), path.join(releaseRoot, 'shema-database.sql'));
await copy(updatesStage, path.join(releaseRoot, 'database-updates'));
await copy(path.join(apiStage, '.env.example'), path.join(releaseRoot, '.env.example'));
await copy(path.join(docsStage, 'DEPLOYMENT_GUIDE.md'), path.join(releaseRoot, 'DEPLOYMENT_GUIDE.md'));
await copy(path.join(docsStage, 'RELEASE_NOTES.md'), path.join(releaseRoot, 'RELEASE_NOTES.md'));
await copy(path.join(stage, 'DEPLOYMENT_MANIFEST.json'), path.join(releaseRoot, 'DEPLOYMENT_MANIFEST.json'));

const bundleStage = path.join(stage, 'bundle');
await fs.mkdir(bundleStage, { recursive: true });
for (const file of [webZip, apiZip, path.join(releaseRoot, 'shema-database.sql'), path.join(releaseRoot, '.env.example'), path.join(releaseRoot, 'DEPLOYMENT_GUIDE.md'), path.join(releaseRoot, 'RELEASE_NOTES.md')]) await copy(file, path.join(bundleStage, path.basename(file)));
await copy(path.join(releaseRoot, 'database-updates'), path.join(bundleStage, 'database-updates'));
await copy(path.join(releaseRoot, 'DEPLOYMENT_MANIFEST.json'), path.join(bundleStage, 'DEPLOYMENT_MANIFEST.json'));
const bundleZip = path.join(releaseRoot, 'shema-cpanel-bundle.zip');
await zip(bundleStage, bundleZip);

const sums = [];
for (const file of [webZip, apiZip, path.join(releaseRoot, 'shema-database.sql'), bundleZip]) sums.push(`${await checksum(file)}  ${path.basename(file)}`);
await fs.writeFile(path.join(releaseRoot, 'SHA256SUMS.txt'), `${sums.join('\n')}\n`, 'utf8');
console.log(`Release artifacts written to ${releaseRoot}`);

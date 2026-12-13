import { spawn } from 'node:child_process';

process.env.SHEMA_TEST_MAIL_MODE = 'capture';

const server = spawn(process.execPath, ['server/index.mjs'], { cwd: process.cwd(), env: process.env, stdio: 'inherit' });
const runner = spawn(process.execPath, ['--test', 'tests/api-contracts.test.mjs'], { cwd: process.cwd(), env: process.env, stdio: 'inherit' });

const exitCode = await new Promise(resolve => {
  runner.once('error', () => resolve(1));
  runner.once('exit', code => resolve(code ?? 1));
});

if (!server.killed) server.kill();
process.exitCode = exitCode;

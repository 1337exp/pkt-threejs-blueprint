import { mkdtemp, readFile, rm, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

// A consumer directory within the project resolves the installed optional peers from the project.
const temp = await mkdtemp(resolve('.pack-check-'));
try {
    const npmCli = process.env.npm_execpath;
    if (!npmCli && process.platform === 'win32') throw new Error('Run this check via npm run check:pack');
    const command = npmCli ? process.execPath : 'npm';
    const args = [...(npmCli ? [npmCli] : []), 'pack', '--ignore-scripts', '--json', '--cache', join(temp, 'cache'), '--pack-destination', temp];
    const pack = spawnSync(command, args, { encoding: 'utf8' });
    if (pack.status !== 0) throw new Error(pack.stderr || `npm pack exited ${pack.status}`);
    const [{ filename }] = JSON.parse(pack.stdout);
    const destination = join(temp, 'node_modules', '@1337exp', 'pkt-threejs-blueprint');
    await mkdir(destination, { recursive: true });
    // Relative paths: GNU tar (Git Bash) reads "E:" in an absolute Windows path as a remote host.
    const unpack = spawnSync('tar', ['-xzf', filename, '-C', join('node_modules', '@1337exp', 'pkt-threejs-blueprint'), '--strip-components=1'], { cwd: temp, encoding: 'utf8' });
    if (unpack.status !== 0) throw new Error(unpack.stderr || 'tar failed');
    const pkg = JSON.parse(await readFile(join(destination, 'package.json'), 'utf8'));
    for (const [key, entry] of Object.entries(pkg.exports)) {
        if (typeof entry !== 'string') await readFile(join(destination, entry.types));
    }
    const consumer = `import { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);\nconst pkg = require(${JSON.stringify(pkg.name + '/package.json')});\nfor (const key of Object.keys(pkg.exports)) { if (key !== './package.json') { await import(pkg.name + key.slice(1)); console.log(key); } }\n`;
    const runner = join(temp, 'consumer.mjs');
    await writeFile(runner, consumer);
    const check = spawnSync(process.execPath, [runner], { encoding: 'utf8' });
    if (check.status !== 0) throw new Error(check.stderr || 'consumer import failed');
    console.log(`Packed exports imported successfully:\n${check.stdout}`);
} finally {
    await rm(temp, { recursive: true, force: true });
}

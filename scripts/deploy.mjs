// Uploads the site to the NAS over SFTP. Settings: _deploy/.env.local
// Usage: npm run deploy            (upload)
//        npm run deploy -- --dry-run  (connect and show what would be uploaded)
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import Client from 'ssh2-sftp-client';

// .env holds the Jellyfin login, which the page reads from the web server.
const FILES = ['index.html', '.env'];
const local = name => fileURLToPath(new URL('../' + name, import.meta.url));

// "#" starts a comment only after whitespace, so passwords may contain it.
function readEnv(file) {
  const env = {};
  for (const line of readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = line.match(/^\s*(\w+)\s*=\s*(?:(["'])(.*)\2|(.*?))\s*(?:\s#.*)?$/);
    if (m) env[m[1]] = m[3] ?? m[4];
  }
  return env;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const env = readEnv(local('_deploy/.env.local'));
  for (const key of ['DEPLOY_HOST', 'DEPLOY_USER', 'DEPLOY_PASS', 'DEPLOY_REMOTE_PATH']) {
    if (!env[key]) throw new Error(`${key} is missing in _deploy/.env.local`);
  }
  const protocol = env.DEPLOY_PROTOCOL || 'sftp';
  if (protocol !== 'sftp') throw new Error(`Protocol "${protocol}" is not supported, only sftp`);
  for (const name of FILES) readFileSync(local(name)); // fail before connecting

  const dir = env.DEPLOY_REMOTE_PATH;
  const sftp = new Client();
  try {
    await sftp.connect({
      host: env.DEPLOY_HOST,
      port: Number(env.DEPLOY_PORT || 22),
      username: env.DEPLOY_USER,
      password: env.DEPLOY_PASS,
    });
    const exists = await sftp.exists(dir);
    if (dryRun) {
      const present = exists ? (await sftp.list(dir)).map(f => f.name) : [];
      console.log(`Remote folder ${dir}: ${exists ? present.join(', ') || '(empty)' : '(does not exist yet)'}`);
      for (const name of FILES) console.log(`Would ${present.includes(name) ? 'overwrite' : 'create'}: ${name}`);
      return;
    }
    if (!exists) await sftp.mkdir(dir, true);
    for (const name of FILES) {
      await sftp.put(local(name), posix.join(dir, name));
      console.log(`Uploaded ${name}`);
    }
  } finally {
    await sftp.end();
  }
}

main().catch(e => {
  console.error('Deploy failed: ' + e.message);
  process.exitCode = 1;
});

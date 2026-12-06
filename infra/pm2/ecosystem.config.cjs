const path = require('node:path');

const repoRoot = path.resolve(__dirname, '../..');
const envFile = path.join(repoRoot, '.env.production');

// Semua konfigurasi selain NODE_ENV dibaca dari .env.production oleh Node
// melalui flag --env-file. Blok `env` sengaja hanya berisi NODE_ENV.
module.exports = {
  apps: [
    {
      name: 'event-platform-api',
      cwd: path.join(repoRoot, 'apps/api'),
      script: 'dist/server.js',
      interpreter: 'node',
      node_args: `--env-file=${envFile}`,
      env: {
        NODE_ENV: 'production',
      },
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      restart_delay: 3_000,
      kill_timeout: 10_000,
      time: true,
    },
    {
      name: 'event-platform-web',
      cwd: path.join(repoRoot, 'apps/web'),
      script: 'server.mjs',
      interpreter: 'node',
      node_args: `--env-file=${envFile}`,
      env: {
        NODE_ENV: 'production',
      },
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '256M',
      restart_delay: 3_000,
      kill_timeout: 10_000,
      time: true,
    },
  ],
};

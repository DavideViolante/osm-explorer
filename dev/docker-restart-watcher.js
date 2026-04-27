const { spawn } = require('child_process');
const chokidar = require('chokidar');

// Services to rebuild/restart when source changes
const SERVICES = ['backend', 'frontend'];

let timer = null;
let running = false;

function restartServices() {
  if (running) return;
  running = true;
  console.log(new Date().toISOString(), 'Building and restarting services (full rebuild):', SERVICES.join(', '));
  // Run `docker compose up -d --build` so images are rebuilt on source changes.
  const cmd = spawn('docker', ['compose', 'up', '-d', '--build', ...SERVICES], { stdio: 'inherit' });
  cmd.on('close', (code) => {
    running = false;
    console.log(new Date().toISOString(), `docker compose exited with code ${code}`);
  });
}

// Watch common app folders and compose file
const watcher = chokidar.watch([
  'backend/src',
  'backend/package.json',
  'frontend/src',
  'frontend/package.json',
  'docker-compose.yml'
], { ignored: /node_modules|\.git/, ignoreInitial: true, persistent: true });

watcher.on('all', (event, path) => {
  console.log(new Date().toISOString(), event, path);
  if (timer) clearTimeout(timer);
  // debounce changes so we don't spam docker while editors save multiple files
  timer = setTimeout(restartServices, 800);
});

process.on('SIGINT', async () => {
  console.log('Shutting down watcher...');
  await watcher.close();
  process.exit(0);
});

module.exports = {
  apps: [{
    name: 'hub-web-api',
    cwd: __dirname,
    script: 'api.ts',
    interpreter: process.execPath,
    node_args: '--import tsx',
    restart_delay: 3000,
  }],
}

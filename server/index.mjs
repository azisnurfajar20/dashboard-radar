import { app } from './app.mjs';
import { config } from './config.mjs';

if (!config.serverless) {
  const address = `http://${config.host}:${config.port}`;
  app.listen(config.port, config.host, error => {
    if (error) {
      console.error(error.code === 'EADDRINUSE'
        ? `RADAR gagal dimulai karena port ${config.port} sudah dipakai. Periksa server yang berjalan di ${address}.`
        : `RADAR gagal dimulai di ${address}. ${error.message}`);
      process.exitCode = 1;
      return;
    }
    console.log(`RADAR API siap di ${address}`);
  });
}

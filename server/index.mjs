import { app } from './app.mjs';
import { config } from './config.mjs';

if (!config.serverless) {
  app.listen(config.port, config.host, () => {
    console.log(`RADAR API siap di http://${config.host}:${config.port}`);
  });
}

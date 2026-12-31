import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { openDatabase } from './db/database.js';

function start(): void {
  const config = loadConfig(process.env);
  const db = openDatabase(config.databasePath);

  const server = createApp({ db, jwtSecret: config.jwtSecret }).listen(
    config.port,
    (error) => {
      if (error) {
        console.error(`Failed to start: ${error.message}`);
        db.$client.close();
        process.exitCode = 1;
        return;
      }
      console.log(`Listening on port ${config.port}`);
    },
  );

  const shutDown = (signal: NodeJS.Signals): void => {
    console.log(`Received ${signal}, shutting down`);
    server.close(() => {
      db.$client.close();
      console.log('Stopped');
    });
  };
  process.once('SIGINT', shutDown);
  process.once('SIGTERM', shutDown);
}

try {
  start();
} catch (error) {
  console.error(
    `Failed to start: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
}

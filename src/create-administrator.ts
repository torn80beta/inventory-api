import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { loadDatabaseConfig } from './config.js';
import { openDatabase } from './db/database.js';
import {
  createAdministrator,
  type NewAdministrator,
} from './workers/create-administrator.js';

async function askForAdministrator(): Promise<NewAdministrator> {
  let hidden = false;
  const output = new Writable({
    write(chunk: Buffer, _encoding, done) {
      if (hidden) done();
      else process.stdout.write(chunk, done);
    },
  });
  const terminal = createInterface({
    input: process.stdin,
    output,
    terminal: process.stdin.isTTY,
    historySize: 0,
  });
  const lines = terminal[Symbol.asyncIterator]();

  const ask = async (question: string, { hide = false } = {}) => {
    process.stdout.write(question);
    // Readline repeats the prompt whenever it redraws the line.
    terminal.setPrompt(question);
    hidden = hide;
    const line = await lines.next();
    hidden = false;
    if (hide) process.stdout.write('\n');
    if (line.done) throw new Error('Cancelled');
    return line.value;
  };

  try {
    return {
      username: await ask('Username: '),
      displayName: await ask('Display name: '),
      password: await ask('Password (not displayed): ', { hide: true }),
    };
  } finally {
    terminal.close();
  }
}

async function run(): Promise<void> {
  const { databasePath } = loadDatabaseConfig(process.env);
  const db = openDatabase(databasePath);
  try {
    const worker = await createAdministrator(db, await askForAdministrator());
    console.log(`Created Administrator ${worker.username}`);
  } finally {
    db.$client.close();
  }
}

try {
  await run();
} catch (error) {
  console.error(
    `Failed to create an Administrator: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
}

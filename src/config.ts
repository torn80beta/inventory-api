import { z } from 'zod';

const databaseSchema = z.object({
  DATABASE_PATH: z.string().min(1).default('./data/inventory.db'),
});

const serverSchema = databaseSchema.extend({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  JWT_SECRET: z.string().min(32),
});

export interface DatabaseConfig {
  databasePath: string;
}

export interface Config extends DatabaseConfig {
  port: number;
  jwtSecret: string;
}

export function loadConfig(environment: NodeJS.ProcessEnv): Config {
  const variables = parseEnvironment(serverSchema, environment);
  return {
    port: variables.PORT,
    databasePath: variables.DATABASE_PATH,
    jwtSecret: variables.JWT_SECRET,
  };
}

/** Settings for commands that use the database but do not run the server. */
export function loadDatabaseConfig(
  environment: NodeJS.ProcessEnv,
): DatabaseConfig {
  const variables = parseEnvironment(databaseSchema, environment);
  return { databasePath: variables.DATABASE_PATH };
}

function parseEnvironment<T extends z.ZodType>(
  schema: T,
  environment: NodeJS.ProcessEnv,
): z.output<T> {
  const result = schema.safeParse(environment);
  if (!result.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

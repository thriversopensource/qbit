import { readFileSync } from 'node:fs';
import type { Redis } from 'ioredis';

type LuaCommand = (...args: Array<string | number>) => Promise<unknown>;

/** Loads src/scripts/<name>.lua and registers it, so calls go out as EVALSHA. */
export function defineLua(client: Redis, name: string, numberOfKeys: number): LuaCommand {
  const lua = readFileSync(new URL(`../scripts/${name}.lua`, import.meta.url), 'utf8');
  client.defineCommand(name, { lua, numberOfKeys });
  const command = (client as unknown as Record<string, LuaCommand>)[name]!;
  return command.bind(client);
}

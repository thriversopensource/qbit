import { logger } from './logger.js';

/** Runs the given steps in order on SIGTERM/SIGINT, then exits. */
export function onShutdown(steps: Array<() => Promise<unknown>>): void {
  let closing = false;
  const close = async (signal: string) => {
    if (closing) return;
    closing = true;
    logger.info({ signal }, 'shutting down');
    setTimeout(() => process.exit(1), 8_000).unref();
    for (const step of steps) {
      await step().catch((err: unknown) => logger.error({ err }, 'shutdown step failed'));
    }
    process.exit(0);
  };
  process.on('SIGTERM', () => void close('SIGTERM'));
  process.on('SIGINT', () => void close('SIGINT'));
}

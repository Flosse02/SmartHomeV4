// Runs once when the server starts (Next.js instrumentation hook): the nightly backup.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { startAutoBackups } = await import('./lib/backup');
  startAutoBackups();
}

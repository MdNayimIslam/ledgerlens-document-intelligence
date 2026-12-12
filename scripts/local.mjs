// Cross-platform entrypoint for the full REST + SQLite workspace.
import { build } from 'vite';
import { createWorkspace } from '../server/index.mjs';
process.env.VITE_LOCAL_API = 'true';
await build();
const port = Number(process.env.PORT ?? 4174);
const workspace = createWorkspace();
const server = workspace.app.listen(port, '127.0.0.1', () => {
  console.log('LedgerLens REST + SQLite ready at http://127.0.0.1:' + port);
});
async function close() {
  server.close();
  await workspace.close();
}
process.once('SIGINT', close);
process.once('SIGTERM', close);

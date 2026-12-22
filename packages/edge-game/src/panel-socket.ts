import { AUTH_PROTOCOL } from './auth.js';

const FIRST_LOOK = 60_000, LONGEST_LOOK = 15 * 60_000;
// Browsers hide why an upgrade was refused. For a signed Extension panel the gateway accepts the
// socket and gives the answer itself. No room is involved, so neither case stores anything.
function accepted(answer: (server: WebSocket) => void): Response {
  const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
  server.accept();
  server.addEventListener('close', () => { try { server.close(); } catch { /* already closed */ } });
  answer(server);
  return new Response(null, { status: 101, webSocket: client, headers: { 'sec-websocket-protocol': AUTH_PROTOCOL, 'cache-control': 'no-store' } });
}
/**
 * This channel has no Studio. Panels show it as not connected, and the setup page offers its Studio link.
 * A viewer can be here before the streamer's first sign-in, so the gateway looks again, less often each
 * time. Once `ready` says yes it closes the socket, and the panel reconnects into its room.
 */
export const channelNotSetUp = (ready: () => Promise<boolean>): Response => accepted((server) => {
  let open = true, timer: ReturnType<typeof setTimeout>;
  const look = (wait: number) => { timer = setTimeout(async () => {
    const found = await ready().catch(() => false);
    if (!open) return;
    if (found) { open = false; server.close(1013, 'Studio is ready.'); }
    else look(Math.min(wait * 2, LONGEST_LOOK));
  }, wait); };
  server.addEventListener('close', () => { open = false; clearTimeout(timer); });
  server.send(JSON.stringify({ type: 'snapshot', protocol: 1, revision: 0, generation: 0, room: null }));
  look(FIRST_LOOK);
});
/** Panels explain close code 4429 as a full round. */
export const roomFull = (): Response => accepted((server) => server.close(4429, 'This round is full.'));

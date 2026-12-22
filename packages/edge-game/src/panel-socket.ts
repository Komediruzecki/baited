import { AUTH_PROTOCOL } from './auth.js';

// Browsers hide why an upgrade was refused. For a signed Extension panel the gateway accepts the
// socket and gives the answer itself. No room is involved, so neither case stores anything.
function accepted(answer: (server: WebSocket) => void): Response {
  const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
  server.accept();
  server.addEventListener('close', () => { try { server.close(); } catch { /* already closed */ } });
  answer(server);
  return new Response(null, { status: 101, webSocket: client, headers: { 'sec-websocket-protocol': AUTH_PROTOCOL, 'cache-control': 'no-store' } });
}
/** This channel has no Studio. Panels show it as not connected, and the setup page offers its Studio link. */
export const channelNotSetUp = (): Response => accepted((server) =>
  server.send(JSON.stringify({ type: 'snapshot', protocol: 1, revision: 0, generation: 0, room: null })));
/** Panels explain close code 4429 as a full round. */
export const roomFull = (): Response => accepted((server) => server.close(4429, 'This round is full.'));

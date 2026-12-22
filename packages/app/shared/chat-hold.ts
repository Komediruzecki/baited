/** Why a channel's chat has to wait although its streamer wants it on. Control decides; Studio shows the reason. */
export type ChatHold = 'full' | 'month';
export const chatHoldText: Readonly<Record<ChatHold, string>> = Object.freeze({
  full: 'All live places are taken. Try connecting chat again in a few minutes.',
  month: 'This month’s play time is used up. Chat connects again on the 1st.',
});

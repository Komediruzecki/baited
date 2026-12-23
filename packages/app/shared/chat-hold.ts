/** Why a channel's chat is off although its streamer didn't turn it off. Control decides; Studio shows the reason. */
export type ChatHold = 'full' | 'month' | 'share' | 'unused';
export const chatHoldText: Readonly<Record<ChatHold, string>> = Object.freeze({
  full: 'All live places are taken. Try connecting chat again in a few minutes.',
  month: 'This month’s play time is used up. Chat connects again on the 1st.',
  share: 'This channel’s play time for the month is used up. Chat connects again on the 1st.',
  unused: 'Chat went off after an hour without a round. Reconnect it to play.',
});

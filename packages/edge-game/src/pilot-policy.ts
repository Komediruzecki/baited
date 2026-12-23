/** Small, explicit pilot limits. Invalid configuration fails closed. */
export interface PilotEnv {
  EDGE_PILOT_ENABLED?: string;
  EDGE_MAX_CHANNELS?: string;
  EDGE_MAX_PARTICIPANTS?: string;
  EDGE_MAX_VIEWER_SOCKETS?: string;
  EDGE_CHAT_EVENTS_PER_MINUTE?: string;
  EDGE_CHANNEL_LOGIN_ALLOWLIST?: string;
  /** `allowlist` (default) admits only listed logins; `open` admits any channel and keeps the list as reserved places. */
  EDGE_ADMISSION?: string;
  /** Who adds card images of their own: `all` (default), or `listed` for the listed channels and those the operator allows. */
  EDGE_CARD_IMAGES?: string;
  /** Channels with Twitch chat connected at the same time. Defaults to the channel limit. */
  EDGE_MAX_LIVE_CHANNELS?: string;
  /** Connected hours per calendar month (UTC), across every channel, before games wait for the next month. 0 is no limit. */
  EDGE_MONTHLY_STREAM_HOURS?: string;
  /** How many of those hours one channel can use. 0 is no limit. */
  EDGE_CHANNEL_MONTHLY_HOURS?: string;
  EDGE_PUBLIC_ORIGIN?: string;
  EDGE_PILOT_SECRET_B64?: string;
}
/** Like `setting`, where 0 (the default) is no limit. */
const hours = (value: string | undefined, max: number) => value === '0' ? 0 : setting(value, 0, max);
function setting(value: string | undefined, fallback: number, max: number): number {
  if (value === undefined || value === '') return fallback;
  if (!/^[1-9]\d*$/.test(value) || Number(value) > max) throw new Error('Invalid pilot limit.');
  return Number(value);
}
export type AdmissionMode = 'allowlist' | 'open';
export function admissionMode(env: PilotEnv): AdmissionMode {
  const value = env.EDGE_ADMISSION || 'allowlist';
  if (value !== 'allowlist' && value !== 'open') throw new Error('Invalid pilot admission.');
  return value;
}
export function cardImages(env: PilotEnv): 'all' | 'listed' {
  const value = env.EDGE_CARD_IMAGES || 'all';
  if (value !== 'all' && value !== 'listed') throw new Error('Invalid pilot card images.');
  return value;
}
export function pilotLimits(env: PilotEnv) {
  const channels = setting(env.EDGE_MAX_CHANNELS, 3, 10);
  return {
    channels,
    liveChannels: setting(env.EDGE_MAX_LIVE_CHANNELS, channels, 50),
    monthlyHours: hours(env.EDGE_MONTHLY_STREAM_HOURS, 100_000),
    channelHours: hours(env.EDGE_CHANNEL_MONTHLY_HOURS, 744),
    participants: setting(env.EDGE_MAX_PARTICIPANTS, 100, 100),
    viewerSockets: setting(env.EDGE_MAX_VIEWER_SOCKETS, 100, 500),
    chatPerMinute: setting(env.EDGE_CHAT_EVENTS_PER_MINUTE, 600, 1200),
    controlsPerMinute: 120,
    joinsPerMinute: 120,
    stateReadsPerMinute: 120,
    microphoneLeaseMs: 30_000,
    speechGapMs: 2_500,
  };
}
export const INITIAL_CHANNEL_LOGINS = ['komediruzecki7', 'lakeeko', 'yahwehwastaken'] as const;
export function pilotLogins(env: PilotEnv): string[] {
  const values = (env.EDGE_CHANNEL_LOGIN_ALLOWLIST ?? INITIAL_CHANNEL_LOGINS.join(',')).split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const limits = pilotLimits(env);
  if (values.length > (admissionMode(env) === 'open' ? limits.liveChannels : limits.channels) || new Set(values).size !== values.length || values.some(v => !/^[a-z0-9_]{1,25}$/.test(v))) throw new Error('Invalid channel allowlist.');
  return values;
}

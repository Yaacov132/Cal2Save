/**
 * Client version reporting helpers (GCP migration V2 §12). The server side (`reportClientVersion` -> client_devices) does not
 * exist yet, so nothing calls these; they are ready and tested for when it does. Pure, no Firebase.
 */
export type ClientPlatform = 'ios' | 'android' | 'web';
export interface ClientInfo { deviceId: string; platform: ClientPlatform; appVersion: string; build?: string }
export interface LastReport { deviceId: string; platform: string; appVersion: string; reportedAt: number }

export const REPORT_MIN_INTERVAL_MS = 24 * 60 * 60 * 1000;
const PLATFORMS: ReadonlySet<string> = new Set(['ios', 'android', 'web']);
const clean = (v: string, max: number) => v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);

export function buildClientInfo(i: { deviceId: string; platform: string; appVersion: string; build?: string }): ClientInfo {
  const info: ClientInfo = {
    deviceId: i.deviceId,
    platform: (PLATFORMS.has(i.platform) ? i.platform : 'web') as ClientPlatform,
    appVersion: clean(i.appVersion, 32) || 'unknown',
  };
  const build = i.build ? clean(i.build, 32) : '';
  if (build) info.build = build;
  return info;
}

/** Report on first run, on any change of device/version/platform, and once per interval so last_seen stays fresh. */
export function shouldReportVersion(last: LastReport | null, current: ClientInfo, now: number, minIntervalMs = REPORT_MIN_INTERVAL_MS): boolean {
  if (!last) return true;
  if (last.deviceId !== current.deviceId || last.appVersion !== current.appVersion || last.platform !== current.platform) return true;
  const age = now - last.reportedAt;
  return age < 0 || age >= minIntervalMs;
}

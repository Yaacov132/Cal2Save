/** Client version reporting helpers (GCP migration V2 §12). Pure: building the report and deciding when to send it. */
import { buildClientInfo, shouldReportVersion, REPORT_MIN_INTERVAL_MS } from '../src/data/clientInfo';

let failures = 0;
function check(c: boolean, m: string) { if (c) console.log(`✅ PASSED: ${m}`); else { failures++; console.error(`❌ FAILED: ${m}`); } }
const DEV = '8b1c3a52-1111-4222-8333-444455556666';

{
  const i = buildClientInfo({ deviceId: DEV, platform: 'android', appVersion: '1.4.2', build: '142' });
  check(i.deviceId === DEV && i.platform === 'android' && i.appVersion === '1.4.2' && i.build === '142', 'CI-001 a normal report keeps its fields');
  check(buildClientInfo({ deviceId: DEV, platform: 'windows-phone', appVersion: '1' }).platform === 'web', 'CI-002 an unknown platform is reported as web');
  check(buildClientInfo({ deviceId: DEV, platform: 'ios', appVersion: '  1.0\n\u0000<script>  ' }).appVersion === '1.0<script>', 'CI-003 the version string is trimmed and stripped of control characters (it is stored server-side)');
  check(buildClientInfo({ deviceId: DEV, platform: 'ios', appVersion: 'v'.repeat(100) }).appVersion.length === 32, 'CI-004 the version string is capped at 32 characters');
  check(buildClientInfo({ deviceId: DEV, platform: 'ios', appVersion: '' }).appVersion === 'unknown', 'CI-005 an empty version is reported as unknown, never empty');
  check(buildClientInfo({ deviceId: DEV, platform: 'ios', appVersion: '1' }).build === undefined, 'CI-006 build is optional');
}
{
  const cur = buildClientInfo({ deviceId: DEV, platform: 'ios', appVersion: '2.0.0' });
  const t0 = 1_000_000_000_000;
  check(shouldReportVersion(null, cur, t0), 'CI-007 the first run reports');
  const last = { deviceId: DEV, platform: 'ios', appVersion: '2.0.0', reportedAt: t0 };
  check(!shouldReportVersion(last, cur, t0 + 60_000), 'CI-008 the same version a minute later does not report again');
  check(shouldReportVersion(last, cur, t0 + REPORT_MIN_INTERVAL_MS), 'CI-009 the same version reports again after the interval (keeps last_seen fresh)');
  check(shouldReportVersion(last, { ...cur, appVersion: '2.0.1' }, t0 + 1000), 'CI-010 a new app version reports immediately');
  check(shouldReportVersion(last, { ...cur, deviceId: '00000000-0000-4000-8000-000000000000' }, t0 + 1000), 'CI-011 a different device id reports immediately');
  check(shouldReportVersion(last, cur, t0 - 5000), 'CI-012 a clock that moved backwards reports (never trust a future timestamp)');
}
console.log(failures === 0 ? '\nALL CLIENT INFO TESTS PASSED' : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);

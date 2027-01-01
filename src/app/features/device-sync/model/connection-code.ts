import { fromBase64, toBase64 } from '../../../core/files/base64';
import { asText, parseList } from '../../../core/storage/parse';
import { decodeFromLink, encodeForLink } from '../../share/model/share-link';

/** The device that invites makes the offer, the one that joins gives the answer. */
export type ConnectionRole = 'offer' | 'answer';

/**
 * All that two browsers have to know of each other to connect directly. Full session descriptions
 * are far too long for a QR code; everything else in them is the same every time.
 */
export interface ConnectionCode {
  readonly role: ConnectionRole;
  readonly user: string;
  readonly password: string;
  /** SHA-256 of the certificate. Only the device that showed the code can have it. */
  readonly fingerprint: Uint8Array;
  /** Address and port, e.g. `192.168.1.20 50000`. */
  readonly hosts: readonly string[];
}

const FORMAT_VERSION = 1;
const MAX_HOSTS = 4;
const FINGERPRINT_BYTES = 32;

// Nothing else gets into the description that is handed to the browser.
const USER = /^[\w+/-]{4,256}$/;
const PASSWORD = /^[\w+/-]{22,256}$/;
const HOST = /^(?:[\da-f.:]{3,45}|[\da-f-]{36}\.local) \d{1,5}$/i;

/** Picks the code out of the description that the browser made. Undefined without a network. */
export function readDescription(sdp: string, role: ConnectionRole): ConnectionCode | undefined {
  const value = (pattern: RegExp) => pattern.exec(sdp)?.[1] ?? '';
  const hosts = [...sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+ \d+) typ host/gim)]
    .map(([, host]) => host)
    // Older networks only know the short addresses, which also keep the QR code small.
    .sort((a, b) => Number(isLongAddress(a)) - Number(isLongAddress(b)))
    .slice(0, MAX_HOSTS);
  const fingerprint = value(/^a=fingerprint:sha-256 ([\da-f:]+)/im);
  return hosts.length > 0 && fingerprint
    ? {
        role,
        user: value(/^a=ice-ufrag:(\S+)/m),
        password: value(/^a=ice-pwd:(\S+)/m),
        fingerprint: Uint8Array.from(fingerprint.split(':'), (byte) => parseInt(byte, 16)),
        hosts,
      }
    : undefined;
}

/** The full description for the browser. */
export function toDescription(code: ConnectionCode): RTCSessionDescriptionInit {
  const fingerprint = Array.from(code.fingerprint, (byte) =>
    byte.toString(16).padStart(2, '0').toUpperCase(),
  ).join(':');
  const lines = [
    'v=0',
    'o=- 1 2 IN IP4 127.0.0.1',
    's=-',
    't=0 0',
    'a=group:BUNDLE 0',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0',
    ...code.hosts.map((host, i) => `a=candidate:${i + 1} 1 udp ${2113937151 - i} ${host} typ host`),
    `a=ice-ufrag:${code.user}`,
    `a=ice-pwd:${code.password}`,
    `a=fingerprint:sha-256 ${fingerprint}`,
    `a=setup:${code.role === 'offer' ? 'actpass' : 'active'}`,
    'a=mid:0',
    'a=sctp-port:5000',
    'a=max-message-size:262144',
  ];
  return { type: code.role, sdp: lines.join('\r\n') + '\r\n' };
}

export function encodeConnection(code: ConnectionCode): Promise<string> {
  const fingerprint = toBase64(code.fingerprint);
  return encodeForLink([
    FORMAT_VERSION,
    code.role,
    code.user,
    code.password,
    fingerprint,
    code.hosts,
  ]);
}

/** Undefined for anything that isn't a code of that role. It comes from outside. */
export async function decodeConnection(
  text: string,
  expected: ConnectionRole,
): Promise<ConnectionCode | undefined> {
  try {
    const value = await decodeFromLink(text);
    if (!Array.isArray(value) || value[0] !== FORMAT_VERSION || value[1] !== expected) {
      return undefined;
    }
    const user = asText(value[2], 256);
    const password = asText(value[3], 256);
    const fingerprint = fromBase64(asText(value[4], 64));
    const hosts = parseList(value[5], (host) =>
      typeof host === 'string' && HOST.test(host) ? host : undefined,
    ).slice(0, MAX_HOSTS);
    const isValid =
      USER.test(user) &&
      PASSWORD.test(password) &&
      fingerprint.length === FINGERPRINT_BYTES &&
      hosts.length > 0;
    return isValid ? { role: expected, user, password, fingerprint, hosts } : undefined;
  } catch {
    return undefined;
  }
}

function isLongAddress(host: string): boolean {
  return host.includes(':');
}

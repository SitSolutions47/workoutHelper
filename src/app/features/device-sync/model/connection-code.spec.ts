import { encodeForLink } from '../../share/model/share-link';
import {
  decodeConnection,
  encodeConnection,
  readDescription,
  toDescription,
} from './connection-code';

const FINGERPRINT = Array.from({ length: 32 }, (_, i) =>
  (i * 7).toString(16).padStart(2, '0').toUpperCase(),
).join(':');

/** As browsers write it, with much more than is needed. */
const SDP = [
  'v=0',
  'o=- 4611731400430051336 2 IN IP4 127.0.0.1',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
  'a=candidate:1 1 udp 2113937151 fd00::1 50001 typ host generation 0',
  'a=candidate:2 1 udp 2113937151 192.168.1.20 50000 typ host generation 0 network-cost 999',
  'a=candidate:3 1 tcp 1518280447 192.168.1.20 9 typ host tcptype active',
  'a=candidate:4 1 udp 1677729535 93.184.216.34 50000 typ srflx raddr 0.0.0.0 rport 0',
  'a=ice-ufrag:aB3+',
  'a=ice-pwd:abcdefghijklmnopqrstuv/x',
  `a=fingerprint:sha-256 ${FINGERPRINT}`,
  'a=setup:actpass',
].join('\r\n');

describe('connection code', () => {
  const code = readDescription(SDP, 'offer');

  it('picks out what the other device needs', () => {
    expect(code).toMatchObject({
      user: 'aB3+',
      password: 'abcdefghijklmnopqrstuv/x',
      hosts: ['192.168.1.20 50000', 'fd00::1 50001'],
    });
    expect(readDescription(SDP.replaceAll('a=candidate', 'a=other'), 'offer')).toBeUndefined();
  });

  it('fits into a small QR code and comes out the same', async () => {
    const text = await encodeConnection(code!);
    expect(text.length).toBeLessThan(300);
    const decoded = await decodeConnection(text, 'offer');
    expect(decoded).toEqual(code);
    expect(readDescription(toDescription(decoded!).sdp ?? '', 'offer')).toEqual(code);
    expect(toDescription(decoded!).sdp).toContain(`a=fingerprint:sha-256 ${FINGERPRINT}\r\n`);
  });

  it('rejects other codes', async () => {
    const text = await encodeConnection(code!);
    expect(await decodeConnection(text, 'answer')).toBeUndefined();
    expect(await decodeConnection('https://example.org', 'offer')).toBeUndefined();
    expect(await decodeConnection('', 'offer')).toBeUndefined();
  });

  it("doesn't let anything else into the description", async () => {
    const fingerprint = btoa(String.fromCharCode(...code!.fingerprint));
    const encode = (user: string, host: string) =>
      encodeForLink([1, 'offer', user, code!.password, fingerprint, [host]]);
    expect(await decodeConnection(await encode('aB3+', '10.0.0.1 1'), 'offer')).toBeDefined();
    for (const [user, host] of [
      ['aB3+\r\na=x', '10.0.0.1 1'],
      ['aB3+', '10.0.0.1 1\r\na=x'],
      ['aB3+', 'example.org 443'],
    ]) {
      expect(await decodeConnection(await encode(user, host), 'offer')).toBeUndefined();
    }
  });
});

import { actionOf, keyName, parseRemoteKeys } from './remote-keys';

describe('remote keys', () => {
  it('knows the keys of common remotes', () => {
    expect(actionOf('MediaPlayPause', {})).toBe('toggle');
    expect(actionOf('PageDown', {})).toBe('skip');
    expect(actionOf('PageUp', {})).toBe('back');
    expect(actionOf('b', {})).toBeUndefined();
    expect(actionOf('constructor', {})).toBeUndefined();
  });

  it('prefers what the user assigned', () => {
    expect(actionOf('PageDown', { PageDown: 'toggle' })).toBe('toggle');
    expect(actionOf('b', { b: 'skip' })).toBe('skip');
  });

  it('names keys the browser only knows by position, and leaves out the ones the page needs', () => {
    expect(keyName({ key: 'Unidentified', code: 'F24' })).toBe('F24');
    expect(keyName({ key: 'Unidentified', code: '' })).toBeUndefined();
    expect(keyName({ key: 'Tab', code: 'Tab' })).toBeUndefined();
  });

  it('drops unknown actions from storage', () => {
    expect(parseRemoteKeys({ a: 'skip', b: 'explode' })).toEqual({ a: 'skip' });
    expect(parseRemoteKeys(null)).toEqual({});
  });
});

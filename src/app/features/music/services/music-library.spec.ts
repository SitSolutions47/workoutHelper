import { isMusicLink, musicAppName } from './music-library';

describe('music links', () => {
  it('only allows web addresses', () => {
    expect(isMusicLink('https://open.spotify.com/playlist/1')).toBe(true);
    expect(isMusicLink('javascript:alert(1)')).toBe(false);
    expect(isMusicLink('music.youtube.com')).toBe(false);
  });

  it('names the app', () => {
    expect(musicAppName('https://music.youtube.com/playlist?list=1')).toBe('YouTube Music');
    expect(musicAppName('https://www.youtube.com/watch?v=1')).toBe('YouTube');
    expect(musicAppName('https://radio.example.com/')).toBe('radio.example.com');
  });
});

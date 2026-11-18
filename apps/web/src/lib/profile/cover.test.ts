import { COVER_PRESETS, COVER_RECOMMENDED, fitWithin, coverStyle, DEFAULT_COVER_CSS, presetIdOf } from './cover';

describe('profile card cover', () => {
  it('uses the default for nothing, and for anything unknown or unsafe', () => {
    for (const value of [undefined, null, '', 'preset:nope', 'https://example.org/x.png', 'javascript:alert(1)', 'data:text/html;base64,AAAA']) {
      expect(coverStyle(value)).toEqual({ background: DEFAULT_COVER_CSS });
    }
  });

  it('gives each built-in cover its own look', () => {
    const looks = COVER_PRESETS.map((p) => coverStyle(`preset:${p.id}`).background);
    expect(new Set(looks).size).toBe(COVER_PRESETS.length);
  });

  it('shows a saved small image as a covering background', () => {
    const image = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
    expect(coverStyle(image)).toMatchObject({ backgroundImage: `url("${image}")`, backgroundSize: 'cover' });
  });

  it('tells which built-in cover is chosen, and null for an uploaded picture', () => {
    expect(presetIdOf('')).toBe('indigo');
    expect(presetIdOf('preset:ocean')).toBe('ocean');
    expect(presetIdOf('preset:gone')).toBe('indigo');
    expect(presetIdOf('data:image/jpeg;base64,/9j/4AAQ')).toBeNull();
  });

  it('keeps the whole picture inside the 4:1 cover, centred, never cropped', () => {
    // A square picture is as tall as the cover and centred, with bands at the sides.
    expect(fitWithin(1000, 1000)).toEqual({ dx: 450, dy: 0, dw: 300, dh: 300 });
    // A very wide picture fills the width and has bands above and below.
    expect(fitWithin(4000, 500)).toEqual({ dx: 0, dy: 75, dw: 1200, dh: 150 });
    // A 4:1 picture fills the cover exactly.
    expect(fitWithin(2400, 600)).toEqual({ dx: 0, dy: 0, dw: 1200, dh: 300 });
    // The picture is never drawn outside the cover.
    for (const [w, h] of [[800, 600], [300, 900], [5000, 1000], [1200, 300]]) {
      const r = fitWithin(w, h);
      expect(r.dx).toBeGreaterThanOrEqual(0);
      expect(r.dy).toBeGreaterThanOrEqual(0);
      expect(r.dx + r.dw).toBeLessThanOrEqual(1200);
      expect(r.dy + r.dh).toBeLessThanOrEqual(300);
    }
  });

  it('names the recommended size the picker shows', () => {
    expect(COVER_RECOMMENDED).toBe('1200 × 300 px (4:1)');
  });

  it('shows an uploaded cover from the media host, and nothing else from outside', () => {
    const id = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
    const uploaded = `https://media.staging.i2hub.in/profile-covers/3f/a8/${id}/1/1600.webp`;
    expect(coverStyle(uploaded)).toMatchObject({ backgroundImage: `url("${uploaded}")` });
    const signed = `${uploaded}?e=1763460000&s=AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde`;
    expect(coverStyle(signed)).toMatchObject({ backgroundImage: `url("${signed}")` });
    expect(coverStyle(`${uploaded}?e=1&s=x'onerror`)).not.toHaveProperty('backgroundImage');
    expect(coverStyle(`http://localhost:4000/media/org-covers/3f/a8/${id}/1/960.webp`)).toHaveProperty('backgroundImage');
    expect(coverStyle(`https://media.test/resumes/3f/a8/${id}/1/960.webp`)).not.toHaveProperty('backgroundImage');
    expect(coverStyle('https://evil.example/x.png')).not.toHaveProperty('backgroundImage');
    expect(coverStyle(`https://media.test/profile-covers/3f/a8/${id}/1/1600.webp")`)).not.toHaveProperty('backgroundImage');
  });
});

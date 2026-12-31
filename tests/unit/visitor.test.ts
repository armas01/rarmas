import { describe, expect, it } from 'vitest';
import { clickName, originOf } from '../../src/scripts/visitor/record';
import { dropToken, keepToken, readToken } from '../../src/scripts/visitor/token';
import { fillDays, label } from '../../src/scripts/visitors';

const link = (html: string) => {
  const box = document.createElement('div');
  box.innerHTML = html;
  return box.querySelector('a')!;
};

describe('visitor token', () => {
  it('is kept in a cookie and can be dropped', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    expect(readToken(document)).toBeNull();
    keepToken(document, id);
    expect(readToken(document)).toBe(id);
    dropToken(document);
    expect(readToken(document)).toBeNull();
  });
});

describe('what is recorded', () => {
  it('names a link by its purpose, never by its address', () => {
    expect(clickName(link('<a href="/cv/Rodo-Armas-CV.pdf">'))).toBe('click:cv');
    expect(clickName(link('<a href="/rodo-armas.vcf">'))).toBe('click:save-contact');
    expect(clickName(link('<a href="mailto:x@example.com">'))).toBe('click:email');
    expect(clickName(link('<a href="https://www.linkedin.com/feed/update/1/">'))).toBe('click:linkedin');
    expect(clickName(link('<li data-project="ai-designing"><a href="/ai-designing/"></a></li>'))).toBe(
      'click:project-ai-designing',
    );
    expect(clickName(link('<a href="#path">'))).toBeNull();
    expect(clickName(link('<a href="https://evil.example/linkedin.com/">'))).toBeNull();
  });
  it('fits what the database accepts, whatever the project is called', () => {
    const name = clickName(link(`<li data-project="${'Ñandú largo '.repeat(6)}"><a href="/x/"></a></li>`));
    expect(name).toMatch(/^(view|read|click):[a-z0-9-]{1,30}$/);
  });
  it('keeps only the name of the site they came from', () => {
    expect(originOf('https://www.linkedin.com/in/someone?trk=1', 'rarmas.cl')).toBe('linkedin.com');
    expect(originOf('https://rarmas.cl/card/', 'rarmas.cl')).toBeNull();
    expect(originOf('', 'rarmas.cl')).toBeNull();
  });
});

describe('dashboard', () => {
  it('reads well', () => {
    expect(label('read:agents')).toBe('Agentic AI');
    expect(label('click:project-lucas')).toBe('Lucas');
    expect(label('linkedin.com')).toBe('linkedin.com');
  });
  it('shows quiet days as zero', () => {
    expect(fillDays([{ day: '2027-01-01', views: 4 }], 3, '2027-01-02')).toEqual([
      { day: '2026-12-31', views: 0 },
      { day: '2027-01-01', views: 4 },
      { day: '2027-01-02', views: 0 },
    ]);
  });
});

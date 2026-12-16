import { describe, test, expect } from 'bun:test';
import { linkHost, normalizeLinkUrl, projectProgress } from '@shared/lib/projects';

describe('project links', () => {
  test('adds https and keeps only web links', () => {
    expect(normalizeLinkUrl('example.com/a')).toBe('https://example.com/a');
    expect(normalizeLinkUrl('http://localhost:3000')).toBe('http://localhost:3000/');
    expect(normalizeLinkUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeLinkUrl('file:///etc/passwd')).toBeNull();
    expect(normalizeLinkUrl('not a link')).toBeNull();
    expect(normalizeLinkUrl('hello')).toBeNull();
  });

  test('host label and progress', () => {
    expect(linkHost('https://www.figma.com/file/x')).toBe('figma.com');
    expect(projectProgress(3, 4)).toBe(0.75);
    expect(projectProgress(0, 0)).toBe(0);
  });
});

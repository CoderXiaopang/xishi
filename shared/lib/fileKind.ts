/** Rough file category for the attachment center, from the MIME type or the extension. */
export type FileKind = 'image' | 'doc' | 'media' | 'other';
export const FILE_KINDS: FileKind[] = ['image', 'doc', 'media', 'other'];

const EXT: Record<string, FileKind> = {};
for (const e of 'png jpg jpeg gif webp bmp svg heic heif avif ico tif tiff'.split(' ')) EXT[e] = 'image';
for (const e of 'pdf doc docx xls xlsx csv ppt pptx txt md markdown rtf odt ods odp pages numbers key epub json html htm xml'.split(' ')) EXT[e] = 'doc';
for (const e of 'mp3 wav m4a aac ogg oga flac opus webm mp4 mov m4v avi mkv wmv 3gp'.split(' ')) EXT[e] = 'media';

export function fileExt(name: string): string {
  const base = (name ?? '').split(/[?#]/)[0]!.split('/').pop() ?? '';
  const i = base.lastIndexOf('.');
  return i > 0 ? base.slice(i + 1).toLowerCase() : '';
}

export function fileKind(name: string, mime?: string | null): FileKind {
  const t = (mime ?? '').toLowerCase();
  if (t.startsWith('image/')) return 'image';
  if (t.startsWith('audio/') || t.startsWith('video/')) return 'media';
  return EXT[fileExt(name)] ?? (t.startsWith('text/') || t.includes('pdf') || t.includes('document') ? 'doc' : 'other');
}

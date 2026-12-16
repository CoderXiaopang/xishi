/** A file name that works on every OS. */
export function safeFileName(name: string, fallback = 'note') {
  const s = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return s || fallback;
}

/** The note as a Markdown file; an explicit title becomes the first heading. */
export function noteToMarkdown(title: string, content: string) {
  const body = content.replace(/\s+$/, '');
  return title ? `# ${title}\n\n${body}\n` : `${body}\n`;
}

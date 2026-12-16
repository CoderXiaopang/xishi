import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { MarkdownRender } from '@/components/Common/MarkdownRender';
import { noteToMarkdown, safeFileName } from '@shared/lib/noteFile';

export function exportMarkdown(title: string, content: string, fallbackName: string) {
  const blob = new Blob([noteToMarkdown(title, content)], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeFileName(title || fallbackName)}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const PRINT_ID = 'xishi-print';
const PRINT_CSS = `
@media screen { #${PRINT_ID} { position: fixed; left: -10000px; top: 0; width: 760px; } }
@media print {
  @page { margin: 18mm 16mm; }
  html, body { background: #fff !important; height: auto !important; overflow: visible !important; }
  body > *:not(#${PRINT_ID}) { display: none !important; }
  #${PRINT_ID} { display: block !important; position: static; width: auto; }
  #${PRINT_ID}, #${PRINT_ID} * { color: #1a1a1a !important; background: transparent !important; box-shadow: none !important; }
  #${PRINT_ID} pre, #${PRINT_ID} code { background: #f4f4f2 !important; }
  #${PRINT_ID} table { border-collapse: collapse !important; }
  #${PRINT_ID} th, #${PRINT_ID} td { border: 1px solid #bbb !important; padding: 6px 10px !important; }
  #${PRINT_ID} h1.xishi-print-title { font-size: 26px; font-weight: 700; margin: 0 0 18px; }
  #${PRINT_ID} img { max-width: 100% !important; page-break-inside: avoid; }
}`;

/**
 * Print the note on its own, which the browser's print dialog can save as PDF.
 * The rendered Markdown is placed off-screen; print CSS hides the rest of the app.
 */
export async function exportPdf(title: string, content: string, fallbackName: string) {
  document.getElementById(PRINT_ID)?.remove();
  const host = document.createElement('div');
  host.id = PRINT_ID;
  const style = document.createElement('style');
  style.textContent = PRINT_CSS;
  host.appendChild(style);
  if (title) {
    const h = document.createElement('h1');
    h.className = 'xishi-print-title';
    h.textContent = title;
    host.appendChild(h);
  }
  const body = document.createElement('div');
  host.appendChild(body);
  document.body.appendChild(host);

  const root = createRoot(body);
  // rendered in its own React root, so it needs its own router (links inside use it)
  root.render(
    <MemoryRouter>
      <MarkdownRender content={content} largeSpacing />
    </MemoryRouter>,
  );
  // let it render, then wait for its images
  await new Promise((r) => setTimeout(r, 400));
  await Promise.all(
    [...host.querySelectorAll('img')].map((img) =>
      img.complete ? null : new Promise((r) => ((img.onload = r), (img.onerror = r), setTimeout(r, 4000))),
    ),
  );

  const oldTitle = document.title;
  document.title = safeFileName(title || fallbackName); // browsers use it as the PDF file name
  const cleanup = () => {
    document.title = oldTitle;
    root.unmount();
    host.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  // some browsers never fire afterprint
  setTimeout(() => document.getElementById(PRINT_ID) === host && cleanup(), 60_000);
}

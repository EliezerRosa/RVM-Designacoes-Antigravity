/**
 * DownloadHelper — Construção segura de arquivos para download / abertura direta na UI 2.
 *
 * 100% desacoplado das demais UIs: gera descritores de arquivo (PNG, HTML imprimível,
 * .ics ou resumo .txt) para que `<a download>` ofereça a opção nativa do sistema de
 * salvar ou abrir imediatamente.
 */

import type { DocumentCarouselItem } from '../ports/documentPort';
import type { DownloadLinkSpec } from './conversationState';

export function sanitizeDownloadFilename(raw: string, fallback: string): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);
  return cleaned || fallback;
}

/**
 * Monta descritor de download nativo para qualquer documento exibido no `DocumentCarousel`
 * (S-140, S-89, S-4, S-1).
 */
export function buildDocumentDownloadSpec(item: DocumentCarouselItem): DownloadLinkSpec | null {
  const docPrefix = item.docType.toUpperCase();
  const datePart = sanitizeDownloadFilename(item.dateStr || '', 'documento');
  const pubPart = item.publisherName ? `_${sanitizeDownloadFilename(item.publisherName, '')}` : '';
  const baseName = `${docPrefix}_${datePart}${pubPart}`;

  if (item.imageBase64) {
    const dataUrl = item.imageBase64.startsWith('data:')
      ? item.imageBase64
      : `data:image/png;base64,${item.imageBase64}`;
    return {
      fileName: `${baseName}.png`,
      mimeType: 'image/png',
      dataUrl,
      label: `Baixar ${docPrefix} (.png)`,
    };
  }

  if (item.htmlContent) {
    const safeTitle = (item.title || docPrefix).replace(/[<>]/g, '');
    const htmlDocument = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <style>
    body { margin: 16px auto; max-width: 900px; font-family: system-ui, -apple-system, sans-serif; color: #0f172a; background: #ffffff; }
    @media print { body { margin: 0; } }
  </style>
</head>
<body>
${item.htmlContent}
</body>
</html>`;
    return {
      fileName: `${baseName}.html`,
      mimeType: 'text/html;charset=utf-8',
      content: htmlDocument,
      label: `Baixar / Abrir ${docPrefix}`,
    };
  }

  return null;
}

/**
 * Gera resumo textual limpo para download de relatórios/listas estruturadas na UI 2.
 */
export function buildReportTextDownloadSpec(params: {
  fileName: string;
  title: string;
  subtitle?: string;
  lines: readonly string[];
  label?: string;
}): DownloadLinkSpec {
  const header = [
    params.title,
    params.subtitle ? params.subtitle : null,
    '='.repeat(Math.min(60, Math.max(20, params.title.length))),
    '',
  ].filter((x): x is string => x !== null);

  return {
    fileName: sanitizeDownloadFilename(params.fileName, 'relatorio-rvm.txt'),
    mimeType: 'text/plain;charset=utf-8',
    content: [...header, ...params.lines].join('\n'),
    label: params.label || 'Baixar / Abrir resumo (.txt)',
  };
}

/**
 * Resolve URL segura (`blob:` no navegador ou `data:` em fallback/ambientes restritos)
 * para links `<a download>` e abertura direta sem falhar em ambientes cross-realm.
 */
export function resolveDownloadHref(spec: DownloadLinkSpec | null | undefined): {
  href: string | null;
  revoke?: () => void;
} {
  if (!spec) return { href: null };
  if (spec.dataUrl) return { href: spec.dataUrl };
  if (spec.content === undefined) return { href: null };

  const mime = spec.mimeType || 'application/octet-stream';
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && typeof Blob !== 'undefined') {
    try {
      const blob = new Blob([spec.content], { type: mime });
      const blobUrl = URL.createObjectURL(blob);
      return {
        href: blobUrl,
        revoke: () => {
          try {
            URL.revokeObjectURL(blobUrl);
          } catch {
            // noop
          }
        },
      };
    } catch {
      // Fallback seguro quando Blob e URL.createObjectURL pertencem a realms distintos (ex.: jsdom)
    }
  }

  const normalizedMime = mime.toLowerCase().includes('charset=') ? mime : `${mime};charset=utf-8`;
  return { href: `data:${normalizedMime},${encodeURIComponent(spec.content)}` };
}

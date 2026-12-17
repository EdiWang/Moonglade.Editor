import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type {
  MarkdownImageUploadOptions,
  MarkdownImageUploadResult,
  MoongladeCodeLanguage
} from './code-editor-options';
import { hasAllowedImageUploadExtension, normalizeAllowedImageExtensions } from './image-upload';
import { sanitizeImageUrl } from './safety';

interface MarkdownImageUploadStatusCallbacks {
  begin?: (files: File[]) => {
    progress: (percent: number) => void;
    finish: (failed: File[], retry: () => void, dismiss: () => void) => void;
  };
  onUploadStart?: (files: readonly File[]) => void;
  onUploadError?: (error: unknown, file: File) => void;
  onUploadComplete?: (result: MarkdownImageUploadStatusResult) => void;
}

interface MarkdownImageUploadStatusResult {
  files: readonly File[];
  uploadedFiles: readonly File[];
  failedFiles: readonly File[];
  markdownImages: readonly string[];
}

export function createMarkdownUploads(
  options: MarkdownImageUploadOptions | undefined,
  getLanguage: () => MoongladeCodeLanguage,
  callbacks: MarkdownImageUploadStatusCallbacks = {}
) {
  if (!options) {
    return { extension: [] as Extension };
  }

  const allowedImageExtensions = normalizeAllowedImageExtensions(options.allowedImageExtensions);

  const pending = new Set<{ from: number; to: number }>();
  const track = EditorView.updateListener.of(update => {
    if (!update.docChanged) return;
    for (const range of pending) {
      range.from = update.changes.mapPos(range.from, -1);
      range.to = update.changes.mapPos(range.to, -1);
    }
  });
  function start(view: EditorView, files: File[], position?: number) {
    if (!options || !shouldHandleImageFiles(files, view, getLanguage)) return;
    const selection = view.state.selection.main;
    const range = { from: position ?? selection.from, to: position ?? selection.to };
    const original = view.state.sliceDoc(range.from, range.to);
    pending.add(range);
    const dismiss = () => pending.delete(range);
    const run = async (batch: File[]) => {
      if (!pending.has(range) || view.state.readOnly || getLanguage() !== 'markdown') return;
      const status = callbacks.begin?.(batch);
      const uploadedFiles: File[] = [];
      const failedFiles: File[] = [];
      const markdownImages: string[] = [];
      callbacks.onUploadStart?.(batch);
      for (const file of batch) {
        if (!pending.has(range)) return;
        try {
          const index = uploadedFiles.length + failedFiles.length;
          const uploaded = status
            ? await options.upload(file, percent => status.progress((100 * index + percent) / batch.length))
            : await options.upload(file);
          markdownImages.push(createMarkdownImageText(uploaded, file, options));
          uploadedFiles.push(file);
        } catch (error) {
          failedFiles.push(file);
          callbacks.onUploadError?.(error, file);
          reportUploadError(options, error, file);
        }
      }
      if (!pending.has(range)) return;
      if (markdownImages.length && !view.state.readOnly && getLanguage() === 'markdown') {
        const { from } = range;
        const to = view.state.sliceDoc(from, range.to) === original ? range.to : from;
        const insert = markdownImages.join('\n\n');
        const current = view.state.selection.main;
        view.dispatch({
          changes: { from, to, insert },
          ...(current.from === from && current.to === to ? {
            selection: { anchor: from + insert.length }, scrollIntoView: true
          } : {})
        });
        range.from = range.to = from + insert.length;
      }
      callbacks.onUploadComplete?.({ files: batch, uploadedFiles, failedFiles, markdownImages });
      if (!status || !failedFiles.length) dismiss();
      status?.finish(failedFiles, () => { void run(failedFiles); }, dismiss);
    };
    void run(files);
  }
  const handlers = EditorView.domEventHandlers({
    paste: (event, view) => {
      const files = getImageFiles(event.clipboardData?.files, allowedImageExtensions);

      if (!shouldHandleImageFiles(files, view, getLanguage)) {
        return false;
      }

      event.preventDefault();
      start(view, files);
      return true;
    },
    drop: (event, view) => {
      const files = getImageFiles(event.dataTransfer?.files, allowedImageExtensions);

      if (!shouldHandleImageFiles(files, view, getLanguage)) {
        return false;
      }

      event.preventDefault();
      view.focus();
      start(view, files, view.posAtCoords({
        x: event.clientX,
        y: event.clientY
      }) ?? undefined);
      return true;
    }
  });
  return {
    extension: [track, handlers],
    clear: () => pending.clear(),
    pick: (view: EditorView, files: FileList) => {
      const images = getImageFiles(files, allowedImageExtensions);
      if (images.length !== files.length) return false;
      start(view, images);
      return true;
    }
  };
}

export function assertOptionalMarkdownImageUploadOptions(value: unknown): asserts value is
  | MarkdownImageUploadOptions
  | undefined {
  if (value === undefined) {
    return;
  }

  if (!value || typeof value !== 'object') {
    throw new TypeError('Moonglade.Editor markdownImageUpload must be an object.');
  }

  const options = value as MarkdownImageUploadOptions;

  if (typeof options.upload !== 'function') {
    throw new TypeError('Moonglade.Editor markdownImageUpload.upload must be a function.');
  }

  if (
    options.allowedImageExtensions !== undefined
    && (
      !Array.isArray(options.allowedImageExtensions)
      || options.allowedImageExtensions.some((extension) => typeof extension !== 'string')
    )
  ) {
    throw new TypeError('Moonglade.Editor markdownImageUpload.allowedImageExtensions must be an array of strings.');
  }

  if (options.getAltText !== undefined && typeof options.getAltText !== 'function') {
    throw new TypeError('Moonglade.Editor markdownImageUpload.getAltText must be a function.');
  }

  if (options.onError !== undefined && typeof options.onError !== 'function') {
    throw new TypeError('Moonglade.Editor markdownImageUpload.onError must be a function.');
  }
}

export function getImageFiles(
  files: FileList | File[] | undefined,
  allowedImageExtensions = normalizeAllowedImageExtensions()
): File[] {
  if (!files) {
    return [];
  }

  return Array.from(files).filter((file) => hasAllowedImageUploadExtension(file, allowedImageExtensions));
}

export function createMarkdownImageText(
  uploaded: MarkdownImageUploadResult | string,
  file: File,
  options: MarkdownImageUploadOptions
): string {
  const result = normalizeUploadResult(uploaded);
  const alt = result.alt ?? options.getAltText?.(file) ?? getDefaultAltText(file);
  const title = result.title ? ` "${escapeMarkdownTitle(result.title)}"` : '';

  return `![${escapeMarkdownAltText(alt)}](${formatMarkdownUrl(result.url)}${title})`;
}

function shouldHandleImageFiles(
  files: File[],
  view: EditorView,
  getLanguage: () => MoongladeCodeLanguage
): boolean {
  return files.length > 0 && getLanguage() === 'markdown' && !view.state.readOnly;
}

function normalizeUploadResult(uploaded: MarkdownImageUploadResult | string): MarkdownImageUploadResult {
  if (typeof uploaded === 'string') {
    return assertUploadUrl({ url: uploaded });
  }

  if (!uploaded || typeof uploaded !== 'object') {
    throw new TypeError('Moonglade.Editor markdown image upload result must be a URL string or object.');
  }

  return assertUploadUrl(uploaded);
}

function assertUploadUrl(result: MarkdownImageUploadResult): MarkdownImageUploadResult {
  if (typeof result.url !== 'string' || result.url.length === 0) {
    throw new TypeError('Moonglade.Editor markdown image upload result url must be a non-empty string.');
  }

  const url = sanitizeImageUrl(result.url);
  if (!url) {
    throw new TypeError('Moonglade.Editor markdown image upload result url must be a safe image URL.');
  }

  return {
    ...result,
    url
  };
}

function getDefaultAltText(file: File): string {
  return file.name
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .trim();
}

export function escapeMarkdownAltText(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').replace(/[\\[\]]/g, '\\$&');
}

function escapeMarkdownTitle(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function formatMarkdownUrl(value: string): string {
  if (/[\s()<>]/.test(value)) {
    return `<${value.replace(/>/g, '%3E')}>`;
  }

  return value;
}

function reportUploadError(options: MarkdownImageUploadOptions, error: unknown, file: File): void {
  if (options.onError) {
    options.onError(error, file);
    return;
  }

  console.error('Moonglade.Editor markdown image upload failed.', error);
}

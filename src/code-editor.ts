import type { EditorHeading } from './heading';
import { language, foldedRanges, unfoldEffect } from '@codemirror/language';
import { createMarkdownTools, showUpload } from './markdown-tools';
import { closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { indentWithTab } from '@codemirror/commands';
import { openSearchPanel } from '@codemirror/search';
import { Compartment, EditorState, type StateEffect, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { MoongladeCodeEditorOptions, MoongladeCodeLanguage } from './code-editor-options';
import { formatCode } from './code-formatter';
import { assertMoongladeCodeLanguage, createLanguageExtension } from './code-languages';
import {
  createCodeMirrorBaseExtensions,
  createDefaultCodeMirrorKeymap,
  focusCodeMirrorSearchPanelField,
  type SearchPanelFocusTarget
} from './code-editor-shared';
import {
  assertOptionalMarkdownImageUploadOptions,
  createMarkdownUploads
} from './markdown-image-upload';
import { createMoongladeCodeEditorTheme } from './code-theme';
import {
  assertHTMLElement,
  assertBoolean,
  assertOptionalBoolean,
  assertOptionalFunction,
  assertOptionalString,
  assertOptionalTextArea,
  assertString
} from './options-validation';

const DEFAULT_EDITOR_HEIGHT = '500px';
const DEFAULT_TAB_SIZE = 2;
const TEXTAREA_SYNC_DEBOUNCE_MS = 200;
const codeEditorValidationContext = 'Moonglade.Editor code editor';
type StatusTone = 'info' | 'success' | 'error';

interface ToolbarElements {
  root: HTMLDivElement;
  replaceButton: HTMLButtonElement;
  formatButton: HTMLButtonElement;
}

export class MoongladeCodeEditor {
  private readonly textarea?: HTMLTextAreaElement;
  private readonly onChange?: (value: string) => void;
  private readonly toolbar: ToolbarElements;
  private readonly uploads: ReturnType<typeof createMarkdownUploads>;
  private readonly tools?: ReturnType<typeof createMarkdownTools>;
  private readonly uploadRows = document.createElement('div');
  private readonly status: HTMLDivElement;
  private readonly languageCompartment = new Compartment();
  private readonly wrappingCompartment = new Compartment();
  private readonly tabSizeCompartment = new Compartment();
  private readonly readOnlyCompartment = new Compartment();
  private readonly editableCompartment = new Compartment();
  private language: MoongladeCodeLanguage;
  private tabSize: number;
  private readOnly: boolean;
  private view: EditorView;
  private statusHideTimer: number | undefined;
  private textareaSyncHandle?: ReturnType<typeof setTimeout>;
  private destroyed = false;

  constructor(options: MoongladeCodeEditorOptions) {
    assertEditorOptions(options);

    this.textarea = options.textarea;
    this.onChange = options.onChange;
    this.language = options.language;
    this.tabSize = options.tabSize ?? DEFAULT_TAB_SIZE;
    this.readOnly = options.readOnly ?? false;

    const initialContent = options.content ?? options.textarea?.value ?? '';
    this.toolbar = this.createToolbar();
    const host = document.createElement('div');
    host.className = 'mg-code-editor-host';
    this.status = document.createElement('div');
    this.status.className = 'mg-code-editor-status mg-code-editor-status-info';
    this.status.hidden = true;
    this.status.setAttribute('aria-live', 'polite');
    this.status.setAttribute('role', 'status');

    options.element.classList.add('mg-code-editor');
    options.element.style.height = options.height ?? DEFAULT_EDITOR_HEIGHT;
    options.element.replaceChildren(this.toolbar.root, host, this.status);
    const tools = options.markdownTools;
    this.uploads = createMarkdownUploads(options.markdownImageUpload, () => this.language, tools ? {
      begin: files => showUpload(this.uploadRows, tools, files)
    } : {
      onUploadStart: (files) => {
        this.showStatus(`Uploading ${formatImageCount(files.length)}...`, 'info', 0);
      },
      onUploadError: (error) => {
        this.showStatus(`Image upload failed: ${getErrorMessage(error)}`, 'error', 6000);
      },
      onUploadComplete: ({ uploadedFiles, failedFiles }) => {
        if (failedFiles.length > 0) {
          if (uploadedFiles.length > 0) {
            this.showStatus(
              `Uploaded ${formatImageCount(uploadedFiles.length)}. ${formatImageCount(failedFiles.length)} failed.`,
              'error',
              6000
            );
          }
          return;
        }

        if (uploadedFiles.length > 0) {
          this.showStatus(`Inserted ${formatImageCount(uploadedFiles.length)}.`, 'success', 1800);
        }
      }
    });
    if (tools) {
      this.uploadRows.className = 'mg-upload-rows';
      options.element.append(this.uploadRows);
      const pick = this.uploads.pick;
      this.tools = createMarkdownTools(this.toolbar.root, tools, () => this.view, pick ? files => {
        if (!pick(this.view, files)) this.showStatus(tools.labels?.['Unsupported image'] ?? 'Unsupported image', 'error', 4000);
      } : undefined);
    }
    this.updateToolbarState();

    this.view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: initialContent,
        extensions: this.createExtensions(options)
      })
    });

    this.writeEditorValue(initialContent, false);
  }

  get dom(): HTMLElement {
    this.ensureActive();
    return this.view.dom;
  }

  getHeadings(): EditorHeading[] {
    this.ensureActive();
    if (this.language !== 'markdown') return [];
    const { state } = this.view;
    const parser = state.facet(language)?.parser;
    const headings: EditorHeading[] = [];
    // The incremental view tree can end before the last offscreen heading.
    parser?.parse(state.doc.toString()).iterate({
      enter(node) {
        if (node.name === 'FencedCode' || node.name === 'CodeBlock') return false;
        const match = /^(?:ATX|Setext)Heading([1-6])$/.exec(node.name);
        if (!match) return;
        let text = '';
        let start = node.from;
        node.node.toTree().iterate({
          enter(part) {
            if (/^(HeaderMark|EmphasisMark|CodeMark|LinkMark|URL|LinkTitle|HTMLTag)$/.test(part.name)) {
              text += state.sliceDoc(start, node.from + part.from);
              start = node.from + part.to;
              return false;
            }
          }
        });
        text += state.sliceDoc(start, node.to);
        headings.push({ position: node.from, level: Number(match[1]), text: text.trim().replace(/\s+/g, ' ') });
        return false;
      }
    });
    return headings;
  }

  getReadingPosition(useSelection = false): number {
    this.ensureActive();
    if (useSelection) return this.view.state.selection.main.head;
    const top = this.view.scrollDOM.getBoundingClientRect().top - this.view.documentTop;
    return this.view.lineBlockAtHeight(Math.max(0, top + this.view.defaultLineHeight)).to;
  }

  goToHeading(position: number): boolean {
    if (!this.getHeadings().some(item => item.position === position)) return false;
    const effects: StateEffect<unknown>[] = [EditorView.scrollIntoView(position, { y: 'start', yMargin: 8 })];
    foldedRanges(this.view.state).between(position, position, (from, to) => {
      if (from < position && position < to) effects.push(unfoldEffect.of({ from, to }));
    });
    this.view.dispatch({ selection: { anchor: position }, effects });
    this.view.focus();
    return true;
  }

  getValue(): string {
    this.ensureActive();
    return this.view.state.doc.toString();
  }

  setValue(value: string): void {
    this.ensureActive();
    assertString(value, codeEditorValidationContext, 'value');

    const previousValue = this.getValue();
    this.view.dispatch({
      changes: {
        from: 0,
        to: this.view.state.doc.length,
        insert: value
      }
    });

    if (value === previousValue) {
      this.cancelScheduledTextareaSync();
      this.writeEditorValue(value, false);
      return;
    }

    this.flushScheduledTextareaSync();
  }

  getLanguage(): MoongladeCodeLanguage {
    this.ensureActive();
    return this.language;
  }

  setLanguage(language: MoongladeCodeLanguage): void {
    this.ensureActive();
    assertMoongladeCodeLanguage(language);

    this.language = language;
    this.updateToolbarState();
    this.view.dispatch({
      effects: this.languageCompartment.reconfigure(createLanguageExtension(language))
    });
  }

  setReadOnly(readOnly: boolean): void {
    this.ensureActive();
    assertBoolean(readOnly, codeEditorValidationContext, 'readOnly');

    this.readOnly = readOnly;
    this.updateToolbarState();
    this.view.dispatch({
      effects: [
        this.readOnlyCompartment.reconfigure(EditorState.readOnly.of(readOnly)),
        this.editableCompartment.reconfigure(EditorView.editable.of(!readOnly))
      ]
    });
  }

  setLineWrapping(enabled: boolean): void {
    this.ensureActive();
    assertBoolean(enabled, codeEditorValidationContext, 'enabled');

    this.view.dispatch({
      effects: this.wrappingCompartment.reconfigure(enabled ? EditorView.lineWrapping : [])
    });
  }

  async format(): Promise<boolean> {
    this.ensureActive();
    this.showStatus('Formatting...', 'info', 0);

    try {
      const result = await formatCode({
        language: this.language,
        value: this.getValue(),
        tabSize: this.tabSize
      });

      if (!result.changed) {
        this.showStatus('No formatting changes.', 'info', 1800);
        return false;
      }

      this.setValue(result.value);
      this.showStatus('Formatted.', 'success', 1800);
      return true;
    } catch (error) {
      this.showStatus(`Formatting failed: ${getErrorMessage(error)}`, 'error', 6000);
      throw error;
    }
  }

  syncToTextarea(): void {
    this.ensureActive();
    if (this.flushScheduledTextareaSync()) {
      return;
    }

    this.writeEditorValue(this.getValue(), true);
  }

  private scheduleTextareaSync(): void {
    if (this.textareaSyncHandle !== undefined) {
      clearTimeout(this.textareaSyncHandle);
    }

    this.textareaSyncHandle = setTimeout(() => {
      this.textareaSyncHandle = undefined;
      this.writeEditorValue(this.getValue(), true);
    }, TEXTAREA_SYNC_DEBOUNCE_MS);
  }

  private cancelScheduledTextareaSync(): void {
    if (this.textareaSyncHandle === undefined) {
      return;
    }

    clearTimeout(this.textareaSyncHandle);
    this.textareaSyncHandle = undefined;
  }

  private flushScheduledTextareaSync(): boolean {
    if (this.textareaSyncHandle === undefined) {
      return false;
    }

    clearTimeout(this.textareaSyncHandle);
    this.textareaSyncHandle = undefined;
    this.writeEditorValue(this.getValue(), true);
    return true;
  }

  private writeEditorValue(value: string, notifyHost: boolean): void {
    if (this.textarea) {
      this.textarea.value = value;
      if (notifyHost) {
        this.textarea.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }

    if (notifyHost) {
      this.onChange?.(value);
    }
  }

  focus(): void {
    this.ensureActive();
    this.view.focus();
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }

    this.flushScheduledTextareaSync();
    this.tools?.destroy();
    this.uploads.clear?.();
    this.uploadRows.remove();
    this.view.destroy();
    this.clearStatusTimer();
    this.destroyed = true;
  }

  private createExtensions(options: MoongladeCodeEditorOptions): Extension[] {
    const defaultKeymap = createDefaultCodeMirrorKeymap();
    const defaultKeymapBeforeTab = defaultKeymap.slice(0, -1);

    return createCodeMirrorBaseExtensions({
      theme: createMoongladeCodeEditorTheme(),
      language: this.languageCompartment.of(createLanguageExtension(this.language)),
      extraExtensions: [
        closeBrackets(),
        this.tabSizeCompartment.of(EditorState.tabSize.of(this.tabSize)),
        this.wrappingCompartment.of(options.lineWrapping ? EditorView.lineWrapping : []),
        this.readOnlyCompartment.of(EditorState.readOnly.of(this.readOnly)),
        this.editableCompartment.of(EditorView.editable.of(!this.readOnly)),
        this.uploads.extension
      ],
      onDocChanged: () => this.scheduleTextareaSync(),
      keymapBindings: [
        ...(this.tools?.keys ?? []),
        ...closeBracketsKeymap,
        ...defaultKeymapBeforeTab,
        ...completionKeymap,
        indentWithTab
      ]
    });
  }

  private ensureActive(): void {
    if (this.destroyed) {
      throw new Error('Moonglade.Editor code editor instance has been destroyed.');
    }
  }

  private createToolbar(): ToolbarElements {
    const root = document.createElement('div');
    root.className = 'mg-code-editor-toolbar';
    root.setAttribute('role', 'toolbar');
    root.setAttribute('aria-label', 'Code editor toolbar');

    const searchGroup = createToolbarButtonGroup('Search and replace');
    const searchButton = createToolbarButton('search', 'Find');
    searchButton.addEventListener('click', () => {
      this.openSearchPanel('search');
    });

    const replaceButton = createToolbarButton('replace', 'Replace');
    replaceButton.addEventListener('click', () => {
      this.openSearchPanel('replace');
    });
    searchGroup.append(searchButton, replaceButton);

    const formatGroup = createToolbarButtonGroup('Formatting');
    const formatButton = createToolbarButton('format', 'Format');
    formatButton.addEventListener('click', () => {
      void this.format().catch(() => undefined);
    });
    formatGroup.append(formatButton);

    root.append(searchGroup, formatGroup);

    return {
      root,
      replaceButton,
      formatButton
    };
  }

  private updateToolbarState(): void {
    const enabled = !this.readOnly && this.language === 'markdown';
    this.tools?.update(enabled);
    if (!enabled) {
      this.uploads.clear?.();
      this.uploadRows.replaceChildren();
    }
    this.toolbar.replaceButton.disabled = this.readOnly;
    this.toolbar.formatButton.disabled = this.readOnly;
  }

  private openSearchPanel(focusTarget: SearchPanelFocusTarget): void {
    this.ensureActive();
    openSearchPanel(this.view);
    this.focusSearchPanelField(focusTarget);
  }

  private focusSearchPanelField(focusTarget: SearchPanelFocusTarget): void {
    focusCodeMirrorSearchPanelField(this.view.dom, focusTarget);
  }

  private showStatus(message: string, tone: StatusTone, autoHideMs: number): void {
    if (this.destroyed) {
      return;
    }

    this.clearStatusTimer();
    this.status.className = `mg-code-editor-status mg-code-editor-status-${tone}`;
    this.status.textContent = message;
    this.status.hidden = false;
    this.status.setAttribute('aria-live', tone === 'error' ? 'assertive' : 'polite');
    this.status.setAttribute('role', tone === 'error' ? 'alert' : 'status');

    if (tone === 'error' && typeof this.status.scrollIntoView === 'function') {
      this.status.scrollIntoView({
        block: 'nearest'
      });
    }

    if (autoHideMs > 0 && typeof window !== 'undefined') {
      this.statusHideTimer = window.setTimeout(() => {
        this.status.hidden = true;
        this.status.textContent = '';
        this.statusHideTimer = undefined;
      }, autoHideMs);
    }
  }

  private clearStatusTimer(): void {
    if (this.statusHideTimer === undefined || typeof window === 'undefined') {
      return;
    }

    window.clearTimeout(this.statusHideTimer);
    this.statusHideTimer = undefined;
  }
}

export function createMoongladeCodeEditor(options: MoongladeCodeEditorOptions): MoongladeCodeEditor {
  return new MoongladeCodeEditor(options);
}

function assertEditorOptions(options: MoongladeCodeEditorOptions): void {
  if (!options || typeof options !== 'object') {
    throw new TypeError('Moonglade.Editor code editor options must be an object.');
  }

  assertHTMLElement(options.element, codeEditorValidationContext, 'element');
  assertOptionalTextArea(options.textarea, codeEditorValidationContext, 'textarea');
  assertOptionalString(options.content, codeEditorValidationContext, 'content');
  assertMoongladeCodeLanguage(options.language);
  assertOptionalString(options.height, codeEditorValidationContext, 'height');
  assertOptionalBoolean(options.lineWrapping, codeEditorValidationContext, 'lineWrapping');
  assertOptionalTabSize(options.tabSize);
  assertOptionalBoolean(options.readOnly, codeEditorValidationContext, 'readOnly');
  assertOptionalMarkdownImageUploadOptions(options.markdownImageUpload);
  assertOptionalFunction(options.onChange, codeEditorValidationContext, 'onChange');
}

function assertOptionalTabSize(value: unknown): asserts value is number | undefined {
  if (value === undefined) {
    return;
  }

  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new TypeError('Moonglade.Editor code editor tabSize must be a positive integer.');
  }
}

function createToolbarButtonGroup(ariaLabel: string): HTMLDivElement {
  const group = document.createElement('div');
  group.className = 'mg-code-editor-toolbar-group';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', ariaLabel);
  return group;
}

function createToolbarButton(command: string, label: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'mg-code-editor-toolbar-button';
  button.dataset.command = command;
  button.title = label;
  button.setAttribute('aria-label', label);
  button.textContent = label;
  button.addEventListener('mousedown', (event) => {
    event.preventDefault();
  });
  return button;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  if (typeof error === 'string' && error.length > 0) {
    return error;
  }

  return 'Unexpected error.';
}

function formatImageCount(count: number): string {
  return count === 1 ? '1 image' : `${count} images`;
}

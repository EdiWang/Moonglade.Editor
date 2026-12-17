import type { EditorView, KeyBinding } from '@codemirror/view';
import type { MoongladeCodeEditorOptions } from './code-editor-options';
import { applyMarkdown, markdownLink } from './markdown-commands';
import { escapeMarkdownAltText } from './markdown-image-upload';

type Tools = NonNullable<MoongladeCodeEditorOptions['markdownTools']>;

const groups = [
  [['bold', 'Bold', 'type-bold'], ['italic', 'Italic', 'type-italic'], ['strike', 'Strikethrough', 'type-strikethrough']],
  [['quote', 'Quote', 'blockquote-left'], ['bullet', 'Bulleted list', 'list-ul'], ['ordered', 'Numbered list', 'list-ol']],
  [['inline', 'Inline code', 'code'], ['block', 'Code block', 'code-square'], ['mermaid', 'Mermaid', 'diagram-3']],
  [['link', 'Link', 'link-45deg'], ['post', 'Published post', 'journal-text'], ['image', 'Image', 'image']],
  [['table', 'Table', 'table'], ['rule', 'Horizontal rule', 'hr']]
];

export function createMarkdownTools(root: HTMLElement, options: Tools, getView: () => EditorView,
  upload?: (files: FileList) => void) {
  const label = (text: string) => options.labels?.[text] ?? text;
  const bar = document.createElement('div');
  bar.className = 'mg-markdown-tools';
  root.prepend(bar);
  const heading = document.createElement('select');
  heading.className = 'mg-code-editor-toolbar-button';
  heading.setAttribute('aria-label', label('Heading'));
  heading.title = label('Heading');
  heading.add(new Option('H', ''));
  for (let i = 1; i <= 6; i++) heading.add(new Option('H' + i, '#'.repeat(i) + ' '));
  heading.addEventListener('change', () => {
    if (heading.value) applyMarkdown(getView(), 'heading', heading.value);
    heading.value = '';
  });
  bar.append(heading);

  let dialog: HTMLDialogElement | undefined;
  function open(command: string, title: string) {
    const view = getView();
    const { doc, selection } = view.state;
    const { from, to } = selection.main;
    const selected = doc.sliceString(from, to);
    const panel = document.createElement('dialog');
    dialog = panel;
    panel.className = 'mg-markdown-dialog';
    panel.setAttribute('aria-label', title);
    const form = document.createElement('form');
    const caption = document.createElement('strong');
    caption.textContent = title;
    form.append(caption);
    panel.append(form);
    root.append(panel);
    panel.addEventListener('close', () => {
      panel.remove();
      if (dialog === panel) {
        dialog = undefined;
        view.focus();
      }
    });

    function field<T extends HTMLInputElement | HTMLSelectElement>(name: string, control: T) {
      const row = document.createElement('label');
      row.textContent = label(name);
      row.append(control);
      form.append(row);
      return control;
    }
    const input = (name: string) => field(name, document.createElement('input'));
    const submit = document.createElement('button');
    submit.className = 'btn btn-primary btn-sm';
    submit.textContent = label('Insert');
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = label('Cancel');
    cancel.className = 'btn btn-outline-secondary btn-sm';
    cancel.onclick = () => panel.close();
    let accept: () => boolean;
    if (command === 'block') {
      const language = field('Language', document.createElement('select'));
      language.add(new Option(label('Plain text'), ''));
      for (const item of options.languages ?? []) language.add(new Option(item.text, item.value));
      accept = () => { applyMarkdown(view, command, language.value); return true; };
    } else if (command === 'image') {
      const line = doc.lineAt(from);
      const image = Array.from(line.text.matchAll(/!\[((?:\\.|[^\]\\])*)\]\((?:<[^>]*>|[^)])*\)/g))
        .find(match => line.from + match.index! <= from && line.from + match.index! + match[0].length >= to);
      if (image) {
        const alt = input('Alternative text');
        alt.value = image[1].replace(/\\([\\[\]])/g, '$1');
        submit.textContent = label('Apply');
        accept = () => {
          const start = line.from + image.index! + 2;
          view.dispatch({ changes: { from: start, to: start + image[1].length, insert: escapeMarkdownAltText(alt.value) } });
          return true;
        };
      } else {
        const file = input('Image');
        file.type = 'file';
        file.accept = 'image/*';
        file.multiple = true;
        file.required = true;
        accept = () => { if (file.files) upload?.(file.files); return true; };
      }
    } else if (command === 'post') {
      const query = input('Search');
      query.type = 'search';
      query.maxLength = 128;
      const list = document.createElement('div');
      list.className = 'mg-markdown-results';
      list.setAttribute('aria-live', 'polite');
      form.append(list);
      submit.hidden = true;
      let request: AbortController | undefined;
      let timer: number;
      function stop() {
        clearTimeout(timer);
        request?.abort();
      }
      function search() {
        stop();
        list.textContent = '…';
        timer = window.setTimeout(async () => {
          request = new AbortController();
          const { signal } = request;
          try {
            const results = await options.searchLinks!(query.value.trim(), signal);
            if (signal.aborted) return;
            list.textContent = '';
            for (const result of results) {
              const link = markdownLink(selected || result.text, result.url);
              if (!link) continue;
              const button = document.createElement('button');
              button.type = 'button';
              button.textContent = result.text;
              const path = document.createElement('small');
              path.textContent = result.url;
              button.append(path);
              button.onclick = () => { applyMarkdown(view, 'link', link); panel.close(); };
              list.append(button);
            }
            if (!list.childElementCount) list.textContent = label('No results');
          } catch {
            if (!signal.aborted) list.textContent = label('Search failed');
          }
        }, 200);
      }
      panel.addEventListener('close', stop);
      query.oninput = search;
      search();
      accept = () => { list.querySelector('button')?.click(); return false; };
    } else {
      const text = input('Text');
      text.value = selected;
      const url = input('URL');
      url.required = true;
      url.oninput = () => url.setCustomValidity('');
      if (selected) url.autofocus = true;
      accept = () => {
        const link = markdownLink(text.value, url.value);
        if (!link) {
          url.setCustomValidity(label('Invalid URL'));
          url.reportValidity();
          return false;
        }
        applyMarkdown(view, 'link', link);
        return true;
      };
    }
    // Dialog fields do not belong to the host's dirty form or save shortcut.
    form.oninput = event => event.stopPropagation();
    form.onkeydown = event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    form.onsubmit = event => {
      event.preventDefault();
      event.stopPropagation();
      if (accept()) panel.close();
    };
    const footer = document.createElement('footer');
    footer.append(cancel, submit);
    form.append(footer);
    panel.showModal();
  }

  const keys: KeyBinding[] = [];
  const shortcuts: Record<string, string> = { bold: 'b', italic: 'i', link: 'k' };
  for (const items of groups) {
    const group = document.createElement('div');
    group.className = 'mg-code-editor-toolbar-group';
    for (const [command, name, icon] of items) {
      if ((command === 'post' && !options.searchLinks) || (command === 'image' && !upload)) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'mg-code-editor-toolbar-button bi bi-' + icon;
      button.dataset.command = command;
      button.title = label(name);
      button.setAttribute('aria-label', button.title);
      const run = () => {
        if (bar.hidden || getView().state.readOnly) return false;
        if (['link', 'post', 'image', 'block'].includes(command)) open(command, label(name));
        else applyMarkdown(getView(), command);
        return true;
      };
      if (shortcuts[command]) {
        const key = shortcuts[command];
        keys.push({ key: 'Mod-' + key, run });
        button.title += ' (' + (/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+') + key.toUpperCase() + ')';
      }
      button.onmousedown = event => event.preventDefault();
      button.onclick = run;
      group.append(button);
    }
    bar.append(group);
  }
  return {
    keys,
    update(enabled: boolean) {
      bar.hidden = !enabled;
      if (!enabled) dialog?.close();
    },
    destroy() {
      dialog?.close();
      dialog = undefined;
      bar.remove();
    }
  };
}

export function showUpload(parent: HTMLElement, options: Tools, files: File[]) {
  const row = document.createElement('div');
  const progress = document.createElement('progress');
  progress.max = 100;
  progress.setAttribute('aria-label', files[0].name);
  row.append(files[0].name, progress);
  row.setAttribute('role', 'status');
  parent.append(row);
  return {
    progress(percent: number) { progress.value = percent; },
    finish(failed: File[], retry: () => void, dismiss: () => void) {
      if (!failed.length) return row.remove();
      row.textContent = (options.labels?.['Upload failed'] ?? 'Upload failed') + ' · ' + failed.map(f => f.name).join(', ');
      for (const [text, action] of [['Retry', retry], ['Dismiss', dismiss]] as const) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-sm btn-outline-secondary';
        button.textContent = options.labels?.[text] ?? text;
        button.onclick = () => { row.remove(); action(); };
        row.append(button);
      }
    }
  };
}

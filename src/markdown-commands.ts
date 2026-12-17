import type { EditorView } from '@codemirror/view';
import { sanitizeLinkUrl } from './safety';

export function applyMarkdown(view: EditorView, command: string, value = ''): void {
  if (view.state.readOnly) return;
  const { doc, selection } = view.state;
  let { from, to } = selection.main;
  const selected = doc.sliceString(from, to);
  const replace = (insert: string, start = insert.length, end = start) => {
    view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: from + start, head: from + end },
      userEvent: 'input.markdown',
      scrollIntoView: true
    });
    view.focus();
  };

  const marks: Record<string, string> = { bold: '**', italic: '*', strike: '~~', inline: '`' };
  if (marks[command]) {
    let mark = marks[command];
    if (command === 'inline') {
      while (selected.includes(mark)) mark += '`';
    }
    const padding = command === 'inline' && /^`|`$/.test(selected) ? ' ' : '';
    const left = mark + padding;
    const right = padding + mark;
    const boldOnly = command === 'italic' && doc.sliceString(Math.max(0, from - 3), from).endsWith('**') &&
      !doc.sliceString(Math.max(0, from - 3), from).endsWith('***');
    if (!boldOnly && from >= left.length && doc.sliceString(from - left.length, from) === left &&
        doc.sliceString(to, to + right.length) === right) {
      from -= left.length;
      to += right.length;
      replace(selected, 0, selected.length);
    } else {
      replace(left + selected + right, left.length, left.length + selected.length);
    }
    return;
  }

  if (['heading', 'quote', 'bullet', 'ordered'].includes(command)) {
    from = doc.lineAt(from).from;
    to = doc.lineAt(to > from && to === doc.lineAt(to).from ? to - 1 : to).to;
    const lines = doc.sliceString(from, to).split('\n');
    const pattern = command === 'heading' ? /^#{1,6}\s+/ : command === 'quote' ? /^> ?/ : /^(?:[-+*]|\d+[.)])\s+/;
    const prefix = (i: number) => command === 'heading' ? value : command === 'quote' ? '> ' :
      command === 'ordered' ? (i + 1) + '. ' : '- ';
    const clear = lines.every((line, i) => line.startsWith(prefix(i)));
    const result = lines.map((line, i) => (clear ? '' : prefix(i)) + line.replace(pattern, '')).join('\n');
    replace(result, selection.main.empty ? result.length : 0, result.length);
    return;
  }

  if (command === 'link') {
    replace(value);
    return;
  }

  const before = from === 0 || doc.sliceString(from - 2, from) === '\n\n' ? '' :
    doc.sliceString(from - 1, from) === '\n' ? '\n' : '\n\n';
  const after = to === doc.length ? '\n' : doc.sliceString(to, to + 2).startsWith('\n\n') ? '' :
    doc.sliceString(to, to + 1) === '\n' ? '\n' : '\n\n';
  if (command === 'block' || command === 'mermaid') {
    const language = command === 'mermaid' ? 'mermaid' : value;
    if (!/^[\w+#-]{0,32}$/.test(language)) return;
    let fence = '```';
    while (selected.includes(fence)) fence += '`';
    const open = before + fence + language + '\n';
    const content = selected || (command === 'mermaid' ? 'flowchart LR\n  A --> B\n  B --> C' : '');
    replace(open + content + '\n' + fence + after, open.length, open.length + content.length);
  } else if (command === 'table' || command === 'rule') {
    const table = '| A | B |\n| --- | --- |\n|   |   |';
    const insert = command === 'table' ? table : '---';
    // Insert beside a selection rather than deleting the selected prose.
    from = to;
    const gap = selected ? '\n\n' : before;
    const pos = gap.length + 2;
    if (command === 'table') replace(gap + insert + after, pos, pos + 1);
    else replace(gap + insert + after);
  }
}

export function markdownLink(text: string, url: string): string | undefined {
  const target = sanitizeLinkUrl(url.trim());
  if (!target || /[<>\\]/.test(target)) return;
  const label = (text || target).replace(/[\r\n]+/g, ' ').replace(/[\\[\]<>]/g, '\\$&');
  return '[' + label + '](' + (/[()]/.test(target) ? '<' + target + '>' : target) + ')';
}

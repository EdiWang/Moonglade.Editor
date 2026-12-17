export interface EditorHeading {
  readonly level: number;
  readonly text: string;
  /** Engine-specific position, valid until the document changes. */
  readonly position: number;
}

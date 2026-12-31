/** What the AI learns when it looks at the finished screen. The picture may be missing; the words are always there. */
export interface ScreenView {
  /** Set when the workspace could not be looked at, with what to tell the AI. */
  hidden?: string;
  /** Rows of the grid that fit without scrolling. */
  rows?: number;
  windows?: SeenWindow[];
  /** JPEG, base64. */
  picture?: string;
  /** Something of the app lies over the windows in the picture. */
  covered?: boolean;
  /** Why there is no picture. */
  noPicture?: string;
}
export interface SeenWindow {
  id: string;
  kind: string;
  title: string;
  /** Its height in pixels, header left out. */
  height: number;
  onScreen: 'all' | 'part' | 'no';
  problems: string[];
}

/** One row of the grid, with the line under it. */
export const ROW = 41;
export const rowsIn = (height: number) => Math.max(1, Math.floor((height + 1) / ROW));

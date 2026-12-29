/**
 * What the parts of the projects page share: its size, its time, the pointer, where it is between
 * the word and the blades, and the words it writes, given in the language of the interface.
 */
import type { CaseSummary } from "../../api/types";
import type { Backdrop } from "./backdrop";
import type { Pose } from "./block";
import type { Fields } from "./fields";
import type { Grains } from "./grains";
import type { Sea } from "./sea";

export type Project = Pick<CaseSummary, "id" | "name" | "start" | "end" | "domains" | "turbines" | "last_run_state">;

/** What the scene writes for a project, and around the list. */
export interface Words {
  /** The word of the first page, which leads to the projects */
  projects: string;
  month: (project: Project) => string;
  dates: (project: Project) => string;
  numbers: (project: Project) => string;
  /** "" when there is nothing left to do */
  state: (project: Project) => string;
  empty: string;
  importing: (name: string) => string;
  search: string;
  searchLabel: string;
  none: string;
}

export interface Pointer {
  x: number;
  y: number;
  /** The same, followed softly */
  softX: number;
  softY: number;
  inside: boolean;
  touch: boolean;
  /** Over a button or the rail, not over the scene itself */
  elsewhere: boolean;
  /** Seconds since it moved */
  still: number;
}

export interface Stage {
  /** Where its words are */
  readonly layer: HTMLElement;
  readonly backdrop: Backdrop;
  readonly grains: Grains;
  readonly sea: Sea;
  readonly fields: Fields;
  /** The page, in its pixels, and the points of the screen in one of them */
  readonly width: number;
  readonly height: number;
  readonly fine: number;
  /** Where the head of the page ends, its help included */
  readonly head: number;
  readonly time: number;
  /** How much it goes on by itself, from 0 (it rests) to 1 */
  readonly life: number;
  /** Reduced motion is asked for */
  readonly calm: boolean;
  readonly at: "home" | "blades";
  /** From 0 to 1: how close the blades are, how much their names show, how far the project is opened, how much of its block there is */
  readonly k: { zoom: number; names: number; opened: number; there: number };
  readonly pointer: Pointer;
  readonly words: Words;
  /** There is no project at all */
  readonly empty: boolean;
  /** An import is on its way */
  readonly busy: boolean;
  /** The chosen project is being opened */
  readonly opening: boolean;
  /** Where the block goes when its project opens */
  readonly stands: Pose | null;
  /** The page of a project is about to take the scene */
  readonly passing: boolean;
  /** The scene is behind the head of another page */
  readonly standing: boolean;
  /** The pointer holds the block, or the blades, and how far it has just drawn them */
  readonly held: { block: boolean; dx: number } | null;
  /** The list is too long for the page: there is a rail under it */
  readonly rail: boolean;
  /** Something under the pointer can be clicked */
  hand: boolean;
  open(): void;
  /** The chosen project, or the list, is another one */
  chosen(): void;
  /** Runs once in a while: `after` seconds from now; the undo cancels it. */
  later(after: number, run: () => void): () => void;
}

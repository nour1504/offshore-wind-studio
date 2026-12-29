/**
 * The wind farms of the projects, asked from the server one by one, laid on their block and handed to
 * the graphics card before they are looked at. The last ones seen stay ready.
 */
import type { FarmPlan } from "../../api/types";
import { lay } from "./farms";
import type { Field, Sea } from "./sea";

const KEPT = 16;

interface Entry {
  field: Field | null;
  plans: FarmPlan[] | null;
  asked: number;
  used: number;
}

export class Fields {
  private readonly entries = new Map<string, Entry>();
  /** Raised when what is known may be out of date */
  private round = 1;
  private uses = 0;

  constructor(
    private readonly sea: Sea,
    private readonly load: (id: string) => Promise<FarmPlan[]>,
  ) {}

  /** The turbines of a project; null while they are on their way. */
  of(id: string): Field | null {
    let entry = this.entries.get(id);
    if (!entry) this.entries.set(id, (entry = { field: null, plans: null, asked: 0, used: 0 }));
    entry.used = ++this.uses;
    if (entry.asked !== this.round) {
      entry.asked = this.round;
      const mine = entry;
      this.load(id).then(
        (plans) => {
          if (plans === mine.plans || this.entries.get(id) !== mine) return;
          mine.field?.drop();
          mine.plans = plans;
          mine.field = this.sea.field(lay(plans));
        },
        // Without its farms, the block shows the sea alone; they are asked for again at the next visit
        () => undefined,
      );
    }
    return entry.field;
  }

  has(id: string): boolean {
    return this.entries.get(id)?.asked === this.round;
  }

  /** They may have changed: each is asked for again when it is needed, and the one known shows until then. */
  refresh() {
    this.round++;
  }

  /** This project is gone: another one may take its identifier. */
  forget(id: string) {
    this.entries.get(id)?.field?.drop();
    this.entries.delete(id);
  }

  /** Keeps only the last ones used, those in `shown` among them. */
  trim(shown: ReadonlySet<string>) {
    if (this.entries.size <= KEPT) return;
    for (const [id, entry] of [...this.entries].sort((a, b) => a[1].used - b[1].used)) {
      if (this.entries.size <= KEPT) return;
      if (shown.has(id) || !entry.field) continue;
      entry.field.drop();
      this.entries.delete(id);
    }
  }
}

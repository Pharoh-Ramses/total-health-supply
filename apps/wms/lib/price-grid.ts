export type Field = "price" | "cost";
type CellId = `${string}:${Field}`;

export type Cell =
  | { status: "editing"; text: string }
  | { status: "error"; text: string; message: string }
  | { status: "saving"; text: string; sent: number | null }
  | { status: "saved"; sent: number | null };

export type Draft = { key: string; sku: string; title: string };

export type Grid = {
  cells: Partial<Record<CellId, Cell>>;
  drafts: Draft[];
  focus: { key: string; field: Field } | null;
};

/** `price` is the staff price only, so retyping an inferred price settles it as a staff price. */
export type Saved = Record<string, { price: number | null; cost: number | null }>;

export type GridAction =
  | { type: "edit"; key: string; field: Field; text: string }
  | { type: "commit"; key: string; field: Field; saved: number | null }
  | { type: "revert"; key: string; field: Field }
  | { type: "failed"; key: string; field: Field; message: string }
  | { type: "pick"; row: Draft; exists: boolean }
  | { type: "sync"; saved: Saved };

export const emptyGrid: Grid = { cells: {}, drafts: [], focus: null };

export type Parsed = { ok: true; value: number | null } | { ok: false; message: string };

export function parseAmount(text: string): Parsed {
  const plain = text.trim().replace(/^\$/, "").replaceAll(",", "").trim();
  if (plain === "") return { ok: true, value: null };
  if (plain.startsWith("-")) return { ok: false, message: "Enter an amount of zero or more." };
  if (!/^(\d+\.?\d*|\.\d+)$/.test(plain)) return { ok: false, message: "Enter an amount like 12.50." };
  return { ok: true, value: Math.round(Number(`${plain}e2`)) / 100 };
}

export function sameAmount(a: number | null, b: number | null): boolean {
  return a === null || b === null ? a === b : Math.round(a * 100) === Math.round(b * 100);
}

function idOf(key: string, field: Field): CellId {
  return `${key}:${field}`;
}

function without(grid: Grid, ...ids: CellId[]): Grid["cells"] {
  return Object.fromEntries(Object.entries(grid.cells).filter(([id]) => !ids.includes(id as CellId)));
}

function dropDraft(grid: Grid, key: string): Grid {
  return {
    ...grid,
    cells: without(grid, idOf(key, "price"), idOf(key, "cost")),
    drafts: grid.drafts.filter((draft) => draft.key !== key),
  };
}

function commit(grid: Grid, key: string, field: Field, saved: number | null): Grid {
  const id = idOf(key, field);
  const cell = grid.cells[id];
  const isDraft = grid.drafts.some((draft) => draft.key === key);
  if (cell === undefined || cell.status === "saved") return isDraft ? dropDraft(grid, key) : grid;
  if (cell.status === "saving") return grid;
  const set = (next: Cell): Grid => ({ ...grid, cells: { ...grid.cells, [id]: next } });
  const parsed = parseAmount(cell.text);
  if (!parsed.ok) return set({ status: "error", text: cell.text, message: parsed.message });
  if (parsed.value === null && isDraft) return dropDraft(grid, key);
  if (sameAmount(parsed.value, saved)) return { ...grid, cells: without(grid, id) };
  if (parsed.value === null && field === "price")
    return set({ status: "error", text: cell.text, message: "Enter a price, or use Charge retail or Restore inferred." });
  return set({ status: "saving", text: cell.text, sent: parsed.value });
}

function sync(grid: Grid, saved: Saved): Grid {
  const cells: Grid["cells"] = {};
  for (const [id, cell] of Object.entries(grid.cells) as Array<[CellId, Cell]>) {
    const [key, field] = id.split(":") as [string, Field];
    const held = saved[key];
    const arrived = held !== undefined && (cell.status === "saving" || cell.status === "saved") && sameAmount(held[field], cell.sent);
    if (cell.status === "saving") cells[id] = arrived ? { status: "saved", sent: cell.sent } : cell;
    else if (cell.status !== "saved" || arrived) cells[id] = cell;
  }
  return { ...grid, cells, drafts: grid.drafts.filter((draft) => saved[draft.key] === undefined) };
}

export function priceGrid(grid: Grid, action: GridAction): Grid {
  switch (action.type) {
    case "edit": {
      const id = idOf(action.key, action.field);
      if (grid.cells[id]?.status === "saving") return grid;
      return { ...grid, cells: { ...grid.cells, [id]: { status: "editing", text: action.text } } };
    }
    case "commit":
      return commit(grid, action.key, action.field, action.saved);
    case "revert": {
      const id = idOf(action.key, action.field);
      if (grid.cells[id]?.status === "saving") return grid;
      if (grid.drafts.some((draft) => draft.key === action.key)) return dropDraft(grid, action.key);
      return { ...grid, cells: without(grid, id) };
    }
    case "failed": {
      const id = idOf(action.key, action.field);
      const cell = grid.cells[id];
      if (cell?.status !== "saving") return grid;
      return { ...grid, cells: { ...grid.cells, [id]: { status: "error", text: cell.text, message: action.message } } };
    }
    case "pick": {
      const focus = { key: action.row.key, field: "price" as const };
      if (action.exists || grid.drafts.some((draft) => draft.key === action.row.key)) return { ...grid, focus };
      return { ...grid, drafts: [...grid.drafts, action.row], focus };
    }
    case "sync":
      return sync(grid, action.saved);
  }
}

export type CellView = { text: string; status: "idle" | Cell["status"]; message: string | null };

export function cellAt(grid: Grid, key: string, field: Field): Cell | undefined {
  return grid.cells[idOf(key, field)];
}

export function cellView(grid: Grid, key: string, field: Field, serverText: string): CellView {
  const cell = cellAt(grid, key, field);
  if (cell === undefined) return { text: serverText, status: "idle", message: null };
  if (cell.status === "saved") return { text: serverText, status: "saved", message: null };
  return { text: cell.text, status: cell.status, message: cell.status === "error" ? cell.message : null };
}

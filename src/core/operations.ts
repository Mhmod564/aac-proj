export type EditAction =
  | { type: 'updateBoard'; changes: { title: string; rows: number; columns: number } }
  | { type: 'addTile'; tileId: string; entryId: string; row: number; column: number }
  | { type: 'replaceEntry'; tileId: string; entryId: string }
  | { type: 'moveTile'; tileId: string; row: number; column: number }
  | { type: 'swapTiles'; tileId: string; otherTileId: string }
  | { type: 'removeTile'; tileId: string }
export type Operation = {
  operationId: string
  issuedAt: string
  baseRevision: number
  action: EditAction
}
export type PendingEdit = { op: Operation; conflict: boolean }

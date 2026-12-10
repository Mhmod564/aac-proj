import { createHash } from 'node:crypto'
import type { Locale } from '../../../generated/prisma/client.js'
import { z } from 'zod'
import type { Tx } from '../auth/service.js'
import { ApiError, missing } from '../auth/security.js'
import { entriesById, visible } from './catalog.js'
import { requireBasics } from './starters.js'
import { boardInput, windowOf, type BoardOperation, type Page } from './validation.js'

const fields = { id: true, title: true, rows: true, columns: true, locale: true, direction: true, revision: true } as const
const physicalOrder = [{ row: 'asc' }, { column: 'asc' }] as const
type Board = Awaited<ReturnType<typeof readBoard>>
type Edit = Partial<z.infer<typeof boardInput>>

async function readBoard(tx: Tx, subject: string, id: string, lock = false) {
  if (lock) await tx.$queryRaw`SELECT id FROM communication_boards WHERE id=${id}::uuid AND owner_id=${subject}::uuid FOR UPDATE`
  const board = await tx.communicationBoard.findFirst({ where: { id, ownerId: subject }, select: fields })
  if (!board) throw missing()
  return board
}
export function checkRevision(current: number, expected: number) {
  if (current !== expected) throw new ApiError(409, 'STALE_REVISION', current)
}
export async function listBoards(tx: Tx, subject: string, page: Page) {
  return windowOf(await tx.communicationBoard.findMany({ where: { ownerId: subject }, select: fields,
    orderBy: { id: 'asc' }, skip: page.offset, take: page.limit + 1 }), page)
}
export function createBoard(tx: Tx, subject: string, input: z.infer<typeof boardInput>) {
  return tx.communicationBoard.create({ data: { ...input, ownerId: subject }, select: fields })
}
export async function getBoard(tx: Tx, subject: string, id: string, language?: Locale) {
  const board = await readBoard(tx, subject, id)
  const tiles = await tx.boardItem.findMany({ where: { boardId: id }, orderBy: [...physicalOrder],
    select: { id: true, row: true, column: true, entryId: true } })
  const entries = await entriesById(tx, subject, tiles.map(tile => tile.entryId), language ?? board.locale)
  const dto = { ...board, tiles: tiles.map(tile => ({ ...tile, entry: entries.get(tile.entryId) ?? null })) }
  return { ...dto, contentDigest: createHash('sha256').update(JSON.stringify(dto)).digest('hex') }
}
export async function duplicateBoard(tx: Tx, subject: string, id: string, title: string) {
  const board = await readBoard(tx, subject, id, true)
  const tiles = await tx.boardItem.findMany({ where: { boardId: id }, select: { row: true, column: true, entryId: true } })
  const ids = [...new Set(tiles.map(tile => tile.entryId))]
  if (await tx.vocabularyEntry.count({ where: { ...visible(subject), id: { in: ids } } }) !== ids.length) {
    throw new ApiError(409, 'ENTRY_UNAVAILABLE')
  }
  return copyTiles(tx, subject, { ...board, title }, tiles)
}
async function copyTiles(tx: Tx, subject: string, input: z.infer<typeof boardInput>, tiles: {row:number,column:number,entryId:string}[]) {
  const { title, rows, columns, locale, direction } = input
  const board = await createBoard(tx, subject, { title, rows, columns, locale, direction })
  if (tiles.length) await tx.boardItem.createMany({ data: tiles.map(tile => ({ ...tile, boardId: board.id, boardRows: rows, boardColumns: columns })) })
  return board
}
export async function copyStarter(tx: Tx, subject: string, title: string, language: Locale) {
  const starter = await requireBasics(tx, language)
  return copyTiles(tx, subject, { ...starter, title }, starter.tiles.map(({row,column,entry}) => ({ row, column, entryId: entry.id })))
}
async function updateMetadata(tx: Tx, board: Board, changes: Edit) {
  const rows = changes.rows ?? board.rows
  const columns = changes.columns ?? board.columns
  if ((rows < board.rows || columns < board.columns) && await tx.boardItem.count({ where: { boardId: board.id,
    OR: [{ row: { gte: rows } }, { column: { gte: columns } }] } })) throw new ApiError(409, 'GRID_OCCUPIED')
  return tx.communicationBoard.update({ where: { id: board.id }, data: { ...changes, revision: { increment: 1 } }, select: fields })
}
export async function editBoard(tx: Tx, subject: string, id: string, expected: number, changes: Edit) {
  const board = await readBoard(tx, subject, id, true)
  checkRevision(board.revision, expected)
  return updateMetadata(tx, board, changes)
}
export async function deleteBoard(tx: Tx, subject: string, id: string, expected: number) {
  const board = await readBoard(tx, subject, id, true)
  checkRevision(board.revision, expected)
  await tx.communicationBoard.delete({ where: { id } })
}
async function applyAction(tx: Tx, subject: string, board: Board, action: BoardOperation['action']) {
  if (action.type === 'updateBoard') return (await updateMetadata(tx, board, action.changes)).revision
  if ('entryId' in action && !await tx.vocabularyEntry.count({ where: { ...visible(subject), id: action.entryId } })) throw missing()
  if ('row' in action && (action.row >= board.rows || action.column >= board.columns)) throw new ApiError(400, 'OUT_OF_BOUNDS')
  const boardId = board.id
  const tile = { boardId, id: action.tileId }
  if (action.type === 'addTile') {
    await tx.boardItem.create({ data: { ...tile, row: action.row, column: action.column, entryId: action.entryId,
      boardRows: board.rows, boardColumns: board.columns } })
  } else {
    const first = await tx.boardItem.findFirst({ where: tile })
    if (!first) throw missing()
    switch (action.type) {
      case 'removeTile':
        await tx.boardItem.delete({ where: tile })
        break
      case 'replaceEntry':
        await tx.boardItem.update({ where: tile, data: { entryId: action.entryId } })
        break
      case 'moveTile':
        await tx.boardItem.update({ where: tile, data: { row: action.row, column: action.column } })
        break
      case 'swapTiles': {
        if (action.otherTileId === first.id) throw new ApiError(400, 'INVALID_REQUEST')
        const other = await tx.boardItem.findFirst({ where: { boardId, id: action.otherTileId } })
        if (!other) throw missing()
        await tx.$executeRaw`SET CONSTRAINTS board_item_slot DEFERRED`
        await tx.boardItem.update({ where: tile, data: { row: other.row, column: other.column } })
        await tx.boardItem.update({ where: { id: other.id, boardId }, data: { row: first.row, column: first.column } })
        break
      }
    }
  }
  return (await tx.communicationBoard.update({ where: { id: boardId }, data: { revision: { increment: 1 } },
    select: { revision: true } })).revision
}

const day = 86400000
export function receiptExpiry(issuedAt: string, now = Date.now()) {
  const issued = Date.parse(issuedAt)
  if (!Number.isFinite(issued) || now - issued >= 30 * day) throw new ApiError(409, 'OPERATION_EXPIRED')
  if (issued - now > 300000) throw new ApiError(400, 'INVALID_OPERATION_TIME')
  return new Date(issued + 31 * day)
}
export async function replay(tx: Tx, actor: string, subject: string, id: string, op: BoardOperation, digest: string) {
  const board = await readBoard(tx, subject, id, true)
  const expiresAt = receiptExpiry(op.issuedAt)
  const inserted = await tx.$executeRaw`INSERT INTO mutation_receipts (actor_id, subject_id, target_id, operation_id, request_digest, expires_at)
    VALUES (${actor}::uuid, ${subject}::uuid, ${id}::uuid, ${op.operationId}::uuid, ${digest}, ${expiresAt})
    ON CONFLICT (actor_id,operation_id) DO NOTHING`
  const where = { actorId_operationId: { actorId: actor, operationId: op.operationId } }
  if (!inserted) {
    const receipt = await tx.mutationReceipt.findUniqueOrThrow({ where })
    if (receipt.subjectId !== subject || receipt.targetId !== id || receipt.requestDigest !== digest || receipt.resultRevision === null) {
      throw new ApiError(409, 'OPERATION_ID_REUSED')
    }
    return { revision: receipt.resultRevision }
  }
  checkRevision(board.revision, op.baseRevision)
  const revision = await applyAction(tx, subject, board, op.action)
  await tx.mutationReceipt.update({ where, data: { resultRevision: revision } })
  await tx.$executeRaw`DELETE FROM mutation_receipts WHERE id IN
    (SELECT id FROM mutation_receipts WHERE expires_at < now() ORDER BY expires_at LIMIT 32 FOR UPDATE SKIP LOCKED)`
  return { revision }
}

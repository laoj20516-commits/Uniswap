import type { Request, Response } from 'express'

export interface ForHandlerContext {
  req: Request
  res: Response
  next: () => void
  pathName: string
}

export interface ForHandler {
  readonly name: string
  matches(ctx: ForHandlerContext): boolean
  handle(ctx: ForHandlerContext): Promise<void> | void
}

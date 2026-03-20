/**
 * Contract metadata API for Activity feed.
 * GET /api/contract-metadata — returns all known contract metadata (address -> { titleKey, descriptorKey?, logos? }).
 * Frontend uses this to display labels and logos for "Unknown" / contract interaction activities
 * without hardcoding addresses in the client. Add or edit entries in config/contractMetadata.ts.
 */

import { Router, Request, Response } from 'express'
import { CONTRACT_METADATA } from '../config/contractMetadata.js'

const router = Router()

/** GET / — return all contract metadata. Keys are lowercase addresses. */
router.get('/', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'public, max-age=300')
  res.json(CONTRACT_METADATA)
})

export default router

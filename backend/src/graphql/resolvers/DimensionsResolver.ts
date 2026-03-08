/**
 * Dimensions Resolver
 *
 * Resolves Dimensions type with id, width, and height fields
 *
 * Schema Definition:
 *   type Dimensions {
 *     id: ID!
 *     height: Float
 *     width: Float
 *   }
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { Maybe } from '../../types/graphql.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
/**
 * Dimensions parent type
 */
export interface DimensionsParent {
  id?: string
  width?: number
  height?: number
}

/**
 * Resolve Dimensions ID field
 * Returns existing ID if present, otherwise generates one
 * Schema: id: ID! (required)
 *
 * @param parent - Dimensions parent object
 * @returns Dimensions ID string
 */
function resolveDimensionsId(parent: DimensionsParent | undefined | null): string {
  if (parent && typeof parent === 'object' && 'id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }
  // Generate ID from width and height if available
  const width = parent?.width
  const height = parent?.height
  if (width !== undefined || height !== undefined) {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `dimensions:${timestamp}:${randomString}:${width ?? 'auto'}:${height ?? 'auto'}`
  }
  // Fallback: generate unique ID
  const timestamp = Number(generateTimestamp('unix'))
  const randomString = Math.random().toString(36).substring(2, 9)
  return `dimensions:${timestamp}:${randomString}`
}

/**
 * Resolve Dimensions width field
 * Schema: width: Float (optional)
 *
 * @param parent - Dimensions parent object
 * @returns Width value or undefined
 */
function resolveDimensionsWidth(parent: DimensionsParent | undefined | null): Maybe<number> {
  if (parent && typeof parent === 'object' && 'width' in parent) {
    const width = parent.width
    // Validate width is a valid number (not NaN/Infinity)
    if (typeof width === 'number' && !isNaN(width) && isFinite(width)) {
      return width
    }
  }
  return undefined
}

/**
 * Resolve Dimensions height field
 * Schema: height: Float (optional)
 *
 * @param parent - Dimensions parent object
 * @returns Height value or undefined
 */
function resolveDimensionsHeight(parent: DimensionsParent | undefined | null): Maybe<number> {
  if (parent && typeof parent === 'object' && 'height' in parent) {
    const height = parent.height
    // Validate height is a valid number (not NaN/Infinity)
    if (typeof height === 'number' && !isNaN(height) && isFinite(height)) {
      return height
    }
  }
  return undefined
}

export const DimensionsResolvers = {
  Dimensions: {
    id: (parent: ResolversParentTypes['Dimensions']) => resolveDimensionsId(parent as DimensionsParent),
    width: (parent: ResolversParentTypes['Dimensions']) => resolveDimensionsWidth(parent as DimensionsParent),
    height: (parent: ResolversParentTypes['Dimensions']) => resolveDimensionsHeight(parent as DimensionsParent),
  },
}


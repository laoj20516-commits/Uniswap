/**
 * Description Translations Resolver
 *
 * Resolves DescriptionTranslations type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'

/**
 * DescriptionTranslations parent type
 * Based on schema: DescriptionTranslations has multiple description fields for different locales
 * (descriptionZhHans, descriptionZhHant, descriptionNlNl, descriptionEnUs, etc.)
 */
export interface DescriptionTranslationsParent {
  id?: string
  descriptionZhHans?: string
  descriptionZhHant?: string
  descriptionNlNl?: string
  descriptionEnUs?: string
  // ... other locale fields
  [key: string]: unknown
}

/**
 * Generate ID for DescriptionTranslations
 * Format: "descriptionTranslations:{timestamp}" or use existing id
 *
 * @param parent - DescriptionTranslations parent object
 * @returns Generated ID string
 */
function generateDescriptionTranslationsId(
  parent: DescriptionTranslationsParent | undefined | null
): string {
  if (!parent || typeof parent !== 'object') {
    return `descriptionTranslations_${getCurrentTimestamp()}_${Math.random().toString(36).substring(2, 9)}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Fallback: generate unique ID
  return `descriptionTranslations_${getCurrentTimestamp()}_${Math.random().toString(36).substring(2, 9)}`
}

export const DescriptionTranslationsResolvers = {
  DescriptionTranslations: {
    id: (parent: ResolversParentTypes['DescriptionTranslations']) =>
      generateDescriptionTranslationsId(parent as DescriptionTranslationsParent),
  },
}


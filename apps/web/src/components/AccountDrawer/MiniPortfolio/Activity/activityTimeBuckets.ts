/**
 * Configurable time bucket system for activity grouping.
 *
 * Design/product can:
 * - Change group labels via i18n keys (e.g. "Last 7 days" vs "This week").
 * - Switch boundaries: rolling (e.g. "past 7 days") vs calendar (e.g. isSameWeek from date-fns).
 * - Add or merge buckets (e.g. "Yesterday" only, or merge "This month" and "This year").
 *
 * To customize: edit DEFAULT_ACTIVITY_TIME_BUCKETS here, or pass a custom array as the third
 * argument to createGroups(activities, hideSpam, customBucketConfig).
 */

import { getYear, isSameDay, isSameWeek } from 'date-fns'

const MS_PER_DAY = 86400000

export type TimeBucketDef = {
  /** Unique id for this bucket (e.g. 'today', 'yesterday', 'year'). */
  id: string
  /** i18n key for group title. Omit for dynamic buckets like 'year' (title = year number). */
  labelKey?: string
  /** Returns true if activity with timestamp tsMs (ms) falls in this bucket; nowMs = Date.now(). */
  test: (tsMs: number, nowMs: number) => boolean
}

/**
 * Default buckets: today, yesterday, this week (calendar), this year (merged with "this month"), then by year.
 * Order matters: first matching bucket wins. Pending is handled separately in createGroups.
 */
export const DEFAULT_ACTIVITY_TIME_BUCKETS: readonly TimeBucketDef[] = [
  {
    id: 'today',
    labelKey: 'common.today',
    test: (tsMs, nowMs) => isSameDay(tsMs, nowMs),
  },
  {
    id: 'yesterday',
    labelKey: 'common.yesterday',
    test: (tsMs, nowMs) => isSameDay(tsMs, nowMs - MS_PER_DAY),
  },
  {
    id: 'thisWeek',
    labelKey: 'common.thisWeek',
    // Same calendar week, excluding today and yesterday
    test: (tsMs, nowMs) =>
      isSameWeek(tsMs, nowMs) &&
      !isSameDay(tsMs, nowMs) &&
      !isSameDay(tsMs, nowMs - MS_PER_DAY),
  },
  {
    id: 'thisYear',
    labelKey: 'common.thisYear',
    // Same calendar year, older than this week (merged "this month" + "this year")
    test: (tsMs, nowMs) =>
      getYear(tsMs) === getYear(nowMs) && !isSameWeek(tsMs, nowMs),
  },
  {
    id: 'year',
    // No labelKey: title = year number
    test: (tsMs, nowMs) => getYear(tsMs) < getYear(nowMs),
  },
] as const

export type ActivityTimeBucketConfig = readonly TimeBucketDef[]

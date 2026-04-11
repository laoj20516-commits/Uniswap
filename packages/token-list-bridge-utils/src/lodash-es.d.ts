declare module 'lodash-es' {
  export function cloneDeep<T>(value: T): T
  export function groupBy<T>(collection: T[], iteratee: (value: T) => string): Record<string, T[]>
  export function merge<TObject, TSource>(object: TObject, source: TSource): TObject & TSource
}

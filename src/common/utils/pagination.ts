import {
  PaginateOptions,
  PaginateResult,
} from '@common/types/pagination.types';

const DEFAULT_PAGINATOR_OPTIONS = {
  limit: 20,
  cursorKey: 'id',
};

/**
 * Factory function que crea una utilidad de paginación reutilizable.
 * @param defaultOptions - Opciones por defecto para `limit` y `cursorKey`.
 */
export async function paginate<T, A>(
  model: { findMany: (args: A) => Promise<any[]> },
  options: PaginateOptions<A>,
): Promise<PaginateResult<T>> {
  const limit = options.pagination.limit
    ? options.pagination.limit
    : DEFAULT_PAGINATOR_OPTIONS.limit;
  const cursor = options.pagination?.cursor;
  const cursorKey =
    options.pagination?.cursorKey ?? DEFAULT_PAGINATOR_OPTIONS.cursorKey;

  const queryArgs = {
    ...options.args,
    take: limit,
    skip: cursor ? 1 : 0,
    cursor: cursor ? { [cursorKey]: cursor } : undefined,
    orderBy: {
      [cursorKey]: 'asc',
    },
  } as A;

  const data = await model.findMany(queryArgs);

  let nextCursor: string | null = null;

  if (data.length === limit) {
    const lastItem = data[data.length - 1] as T & { [key: string]: any };
    nextCursor = lastItem[cursorKey];
  }

  return { data: data as T[], nextCursor };
}

const PAGE_SIZE = 1_000;

/** Reads `query` a page at a time; run it in a repeatable-read transaction, so the pages fit together. */
export async function* readPages<T>(query: (page: { skip: number; take: number }) => Promise<T[]>) {
  for (let skip = 0; ; skip += PAGE_SIZE) {
    const rows = await query({ skip, take: PAGE_SIZE });
    yield* rows;
    if (rows.length < PAGE_SIZE) return;
  }
}

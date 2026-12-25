// NetSuite lists shipments oldest first and cannot be asked for a batch there, so the walk takes the last three pages. A page has to start at a multiple of its size.
export default function last({ steps }: any) {
  const all = Number(steps.many?.totalResults) || 0, size = 200, start = Math.max(0, (Math.ceil(all / size) - 3) * size);
  return { offset: start, left_out: start };
}

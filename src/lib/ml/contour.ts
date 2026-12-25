export type ContourSegment = readonly [x1: number, y1: number, x2: number, y2: number];

/**
 * Marching squares: line segments where a grid of values crosses `level`.
 * `values` holds (columns + 1) * (rows + 1) corners, row by row. The result is
 * in grid units, from 0 to columns and 0 to rows.
 */
export function contour(values: ArrayLike<number>, columns: number, rows: number, level: number): ContourSegment[] {
  const out: ContourSegment[] = [];
  const at = (i: number, j: number) => values[j * (columns + 1) + i];
  const cut = (a: number, b: number) => (a === b ? 0.5 : (level - a) / (b - a));
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) {
      const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      const top = [i + cut(a, b), j] as const;
      const right = [i + 1, j + cut(b, c)] as const;
      const bottom = [i + cut(d, c), j + 1] as const;
      const left = [i, j + cut(a, d)] as const;
      const add = (p: readonly [number, number], q: readonly [number, number]) => out.push([...p, ...q]);
      const code = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0);
      if (code === 1 || code === 14) add(left, bottom);
      else if (code === 2 || code === 13) add(bottom, right);
      else if (code === 3 || code === 12) add(left, right);
      else if (code === 4 || code === 11) add(top, right);
      else if (code === 6 || code === 9) add(top, bottom);
      else if (code === 7 || code === 8) add(left, top);
      else if (code === 5 || code === 10) {
        // Two opposite corners are high: the middle value says which way they join.
        const joined = (a + b + c + d) / 4 > level;
        if ((code === 5) === joined) {
          add(left, top);
          add(bottom, right);
        } else {
          add(top, right);
          add(left, bottom);
        }
      }
    }
  return out;
}

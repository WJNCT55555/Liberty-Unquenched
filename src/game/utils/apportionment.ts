/** Proportional seats. Stable sorting breaks equal remainders in input order. */
export function largestRemainder<T extends string>(
  votes: Partial<Record<T, number>>,
  totalSeats: number,
): Partial<Record<T, number>> {
  const ids = Object.keys(votes) as T[];
  const seats: Partial<Record<T, number>> = {};
  const validVotes = ids.reduce((total, id) => total + (votes[id] ?? 0), 0);
  if (!Number.isFinite(validVotes) || validVotes <= 0) {
    for (const id of ids) seats[id] = 0;
    return seats;
  }

  let remaining = totalSeats;
  const fractions = ids.map(id => {
    const quota = (votes[id] ?? 0) / validVotes * totalSeats;
    const whole = Math.floor(quota);
    seats[id] = whole;
    remaining -= whole;
    return { id, fraction: quota - whole };
  });
  fractions.sort((a, b) => b.fraction - a.fraction);
  for (const { id } of fractions.slice(0, remaining)) {
    seats[id] = (seats[id] ?? 0) + 1;
  }
  return seats;
}

export type PostingSlot = { time: number; day?: number; window?: number };
export type BestTimes = { days: number[]; hours: number[] };

// for channels whose provider has no bestTimes
export const defaultBestTimes: BestTimes = {
  days: [2, 3, 4, 1, 5, 6, 0],
  hours: [9, 12, 17],
};

// A slot is stored in UTC: its minute of the UTC day and the UTC weekday it
// starts on. The user picks them on their own clock (offset: minutes ahead of
// UTC), so a slot near midnight can move a day either way.
export const slotToUtc = (
  day: number | undefined,
  minute: number,
  offset: number,
  window?: number
): PostingSlot => {
  const utcMinute = minute - offset;
  const shift = Math.floor(utcMinute / 1440);
  return {
    time: ((utcMinute % 1440) + 1440) % 1440,
    ...(day === undefined ? {} : { day: (day + shift + 7) % 7 }),
    ...(window ? { window } : {}),
  };
};

// A weekly goal spread over the best days first, then their next best hours,
// each slot an hour long so every post gets its own minute
export const recommendedSlots = (
  bestTimes: BestTimes,
  goal: number,
  offset: number
) =>
  [
    ...Array(
      Math.min(goal, bestTimes.days.length * bestTimes.hours.length)
    ).keys(),
  ].map((i) =>
    slotToUtc(
      bestTimes.days[i % bestTimes.days.length],
      bestTimes.hours[Math.floor(i / bestTimes.days.length)] * 60,
      offset,
      60
    )
  );

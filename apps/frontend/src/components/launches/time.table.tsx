'use client';

import React, { FC, useCallback, useMemo, useState } from 'react';
import { Integrations } from '@gitroom/frontend/components/launches/calendar.context';
import dayjs from 'dayjs';
import { deleteDialog } from '@gitroom/react/helpers/delete.dialog';
import { Select } from '@gitroom/react/form/select';
import { Button } from '@gitroom/react/form/button';
import utc from 'dayjs/plugin/utc';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
// @ts-ignore
import useKeypress from 'react-use-keypress';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import { sortBy } from 'lodash';
import { usePreventWindowUnload } from '@gitroom/react/helpers/use.prevent.window.unload';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { newDayjs } from '@gitroom/frontend/components/layout/set.timezone';
import clsx from 'clsx';
import {
  TrashIcon,
  PlusIcon,
  DelayIcon,
} from '@gitroom/frontend/components/ui/icons';

dayjs.extend(utc);

const hours = [...Array(24).keys()].map((i) => ({
  value: i,
}));

const minutes = [...Array(60).keys()].map((i) => ({
  value: i,
}));

// Monday first; 0 is Sunday, like dayjs
const weekdays = [1, 2, 3, 4, 5, 6, 0];

// for channels whose provider has no bestTimes
const defaultBestTimes = { days: [2, 3, 4, 1, 5, 6, 0], hours: [9, 12, 17] };

type Slot = Integrations['time'][number];

// A slot is stored in UTC: its minute of the UTC day and the UTC weekday it
// starts on. The user picks them on their own clock, so a slot near midnight
// can move a day either way.
const toUtc = (day: number | undefined, minute: number, window?: number) => {
  const utcMinute = minute - newDayjs().utcOffset();
  const shift = Math.floor(utcMinute / 1440);
  return {
    time: ((utcMinute % 1440) + 1440) % 1440,
    ...(day === undefined ? {} : { day: (day + shift + 7) % 7 }),
    ...(window ? { window } : {}),
  };
};

const toLocal = ({ time, day }: Slot) => {
  const minute = time + newDayjs().utcOffset();
  const shift = Math.floor(minute / 1440);
  return {
    minute: ((minute % 1440) + 1440) % 1440,
    day: day === undefined ? undefined : (day + shift + 7) % 7,
  };
};

const formatMinute = (minute: number) =>
  dayjs.utc().startOf('day').add(minute, 'minutes').format('HH:mm');

export const TimeTable: FC<{
  integration: Integrations;
  mutate: () => void;
}> = (props) => {
  const t = useT();
  const {
    integration: { time },
    mutate,
  } = props;
  const [currentTimes, setCurrentTimes] = useState<Slot[]>([...time]);
  const [hour, setHour] = useState(0);
  const [minute, setMinute] = useState(0);
  const [day, setDay] = useState<number | undefined>(undefined);
  const [slotWindow, setSlotWindow] = useState(0);
  const bestTimes = props.integration.bestTimes || defaultBestTimes;
  const [goal, setGoal] = useState(3);
  const fetch = useFetch();
  const modal = useModals();
  usePreventWindowUnload(true);

  const askClose = useCallback(async () => {
    if (
      !(await deleteDialog(
        t(
          'are_you_sure_you_want_to_close_the_window',
          'Are you sure you want to close the window?'
        ),
        t('yes_close', 'Yes, close')
      ))
    ) {
      return;
    }
    modal.closeAll();
  }, []);

  useKeypress('Escape', askClose);

  const removeSlot = useCallback(
    (index: number) => async () => {
      if (
        !(await deleteDialog(
          t(
            'are_you_sure_you_want_to_delete_this_slot',
            'Are you sure you want to delete this slot?'
          )
        ))
      ) {
        return;
      }
      setCurrentTimes((prev) => prev.filter((_, i) => i !== index));
    },
    []
  );

  const addHour = useCallback(() => {
    setCurrentTimes((prev) => [
      ...prev,
      toUtc(day, hour * 60 + minute, slotWindow),
    ]);
  }, [hour, minute, day, slotWindow]);

  // the goal spread over the best days first, then their next best hours,
  // each slot an hour long so every post gets its own minute
  const generate = useCallback(() => {
    setCurrentTimes(
      [...Array(goal).keys()].map((i) =>
        toUtc(
          bestTimes.days[i % bestTimes.days.length],
          bestTimes.hours[Math.floor(i / bestTimes.days.length)] * 60,
          60
        )
      )
    );
  }, [goal, bestTimes]);

  const times = useMemo(() => {
    return sortBy(
      currentTimes.map((slot, index) => {
        const local = toLocal(slot);
        return {
          index,
          // every day first, then the week from Monday
          order:
            (local.day === undefined ? -1 : (local.day + 6) % 7) * 1440 +
            local.minute,
          day:
            local.day === undefined
              ? t('every_day', 'Every day')
              : dayjs().day(local.day).format('dddd'),
          formatted: slot.window
            ? `${formatMinute(local.minute)} – ${formatMinute(
                local.minute + slot.window
              )}`
            : formatMinute(local.minute),
        };
      }),
      (p) => p.order
    );
  }, [currentTimes]);

  const save = useCallback(async () => {
    await fetch(`/integrations/${props.integration.id}/time`, {
      method: 'POST',
      body: JSON.stringify({
        time: currentTimes,
      }),
    });
    mutate();
    modal.closeAll();
  }, [currentTimes]);

  return (
    <div className="relative w-full max-w-[400px] mx-auto">
      {/* Add Time Slot Section */}
      <div className="bg-newBgColorInner rounded-[12px] p-[20px] border border-newTableBorder">
        <div className="text-[15px] font-semibold mb-[16px] flex items-center gap-[8px]">
          <DelayIcon size={18} className="text-[#612BD3]" />
          {t('add_time_slot', 'Add Time Slot')}
        </div>

        <div className="flex gap-[12px] items-end mb-[12px]">
          <div className="flex-1">
            <Select
              label={t('day', 'Day')}
              name="day"
              disableForm={true}
              hideErrors={true}
              value={day === undefined ? '' : day}
              onChange={(e) =>
                setDay(e.target.value === '' ? undefined : Number(e.target.value))
              }
            >
              <option value="">{t('every_day', 'Every day')}</option>
              {weekdays.map((d) => (
                <option key={d} value={d}>
                  {dayjs().day(d).format('dddd')}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex-1">
            <Select
              label={t('post_within', 'Post within')}
              name="window"
              disableForm={true}
              hideErrors={true}
              value={slotWindow}
              onChange={(e) => setSlotWindow(Number(e.target.value))}
            >
              <option value={0}>{t('exact_time', 'The exact time')}</option>
              <option value={15}>{t('random_15_minutes', 'A random minute of 15 minutes')}</option>
              <option value={30}>{t('random_30_minutes', 'A random minute of 30 minutes')}</option>
              <option value={60}>{t('random_hour', 'A random minute of the hour')}</option>
              <option value={120}>{t('random_2_hours', 'A random minute of 2 hours')}</option>
            </Select>
          </div>
        </div>
        <div className="flex gap-[12px] items-end">
          <div className="flex-1">
            <Select
              label={t('hour', 'Hour')}
              name="hour"
              disableForm={true}
              hideErrors={true}
              value={hour}
              onChange={(e) => setHour(Number(e.target.value))}
            >
              {hours.map((h) => (
                <option key={h.value} value={h.value}>
                  {h.value.toString().padStart(2, '0')}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex-1">
            <Select
              label={t('minutes', 'Minutes')}
              name="minutes"
              disableForm={true}
              hideErrors={true}
              value={minute}
              onChange={(e) => setMinute(Number(e.target.value))}
            >
              {minutes.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.value.toString().padStart(2, '0')}
                </option>
              ))}
            </Select>
          </div>
          <button
            type="button"
            onClick={addHour}
            className="h-[42px] px-[16px] bg-[#612BD3] hover:bg-[#7640e0] transition-colors rounded-[8px] flex items-center gap-[6px] text-white text-[14px] font-medium"
          >
            <PlusIcon size={14} />
            {t('add', 'Add')}
          </button>
        </div>
      </div>

      {/* Generate Section */}
      <div className="mt-[20px] bg-newBgColorInner rounded-[12px] p-[20px] border border-newTableBorder">
        <div className="text-[15px] font-semibold mb-[8px]">
          {t('generate_from_goal', 'Generate from a posting goal')}
        </div>
        <div className="text-[13px] text-newTextColor/60 mb-[16px]">
          {t(
            'generate_from_goal_hint',
            "Spreads the posts over this platform's best days and hours, each at a random minute of its hour. Replaces the slots below."
          )}
        </div>
        <div className="flex gap-[12px] items-end">
          <div className="flex-1">
            <Select
              label={t('posts_per_week', 'Posts per week')}
              name="goal"
              disableForm={true}
              hideErrors={true}
              value={goal}
              onChange={(e) => setGoal(Number(e.target.value))}
            >
              {[
                ...Array(
                  bestTimes.days.length * bestTimes.hours.length
                ).keys(),
              ].map((i) => (
                <option key={i + 1} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </Select>
          </div>
          <button
            type="button"
            onClick={generate}
            className="h-[42px] px-[16px] bg-[#612BD3] hover:bg-[#7640e0] transition-colors rounded-[8px] flex items-center gap-[6px] text-white text-[14px] font-medium"
          >
            {t('generate', 'Generate')}
          </button>
        </div>
      </div>

      {/* Time Slots List */}
      <div className="mt-[20px]">
        <div className="text-[14px] text-newTextColor/60 mb-[12px]">
          {t('scheduled_times', 'Scheduled Times')} ({times.length})
        </div>

        {times.length === 0 ? (
          <div className="text-center py-[32px] text-newTextColor/40 text-[14px] border border-dashed border-newTableBorder rounded-[12px]">
            {t('no_time_slots', 'No time slots added yet')}
          </div>
        ) : (
          <div className="flex flex-col gap-[8px]">
            {times.map((timeSlot) => (
              <div
                key={timeSlot.index}
                className={clsx(
                  'group flex items-center justify-between',
                  'h-[48px] px-[16px] rounded-[8px]',
                  'bg-newBgColorInner border border-newTableBorder',
                  'hover:border-[#612BD3]/40 transition-colors'
                )}
              >
                <div className="flex items-center gap-[12px]">
                  <div className="w-[8px] h-[8px] rounded-full bg-[#612BD3]" />
                  <span className="text-[14px] text-newTextColor/60 w-[90px]">
                    {timeSlot.day}
                  </span>
                  <span className="text-[15px] font-medium tabular-nums">
                    {timeSlot.formatted}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={removeSlot(timeSlot.index)}
                  className="opacity-0 group-hover:opacity-100 transition-opacity p-[8px] hover:bg-red-500/10 rounded-[6px] text-red-400 hover:text-red-500"
                >
                  <TrashIcon size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Save Button */}
      <div className="mt-[24px]">
        <Button type="button" className="w-full rounded-[8px]" onClick={save}>
          {t('save_changes', 'Save Changes')}
        </Button>
      </div>
    </div>
  );
};

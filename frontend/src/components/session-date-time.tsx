"use client";

import * as Popover from "@radix-ui/react-popover";
import { CalendarDays, ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { useController, type Control } from "react-hook-form";
import type { SessionInput } from "../lib/api-client";
import { DayPicker } from "react-day-picker";

const formatDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function localDay(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, "0"))
    .join("-");
}

export type ScheduleFields = Omit<SessionInput, "startsAt"> & { sessionDate: string; sessionTime: string };

export function SessionDateTime({ control, container }: {
  control: Control<ScheduleFields>;
  container: HTMLDialogElement | null;
}) {
  const { field: dateField, fieldState: { invalid: missingDate } } = useController({
    control, name: "sessionDate", rules: { required: true },
  });
  const { field: timeField } = useController({ control, name: "sessionTime", rules: { required: true } });
  const date = dateField.value ? new Date(`${dateField.value}T12:00`) : undefined;
  const [open, setOpen] = useState(false);
  const errorId = useId();

  function choose(day: Date) {
    dateField.onChange(localDay(day));
    setOpen(false);
  }

  return (
    <fieldset className="session-date-time wide">
      <legend>Date and time <span>Local time</span></legend>
      <div className="session-date-time-fields">
        <div className="form-field">
          <span>Date</span>
          <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger
              ref={dateField.ref}
              className="session-date-trigger"
              aria-label={date ? `Session date: ${formatDate.format(date)}` : "Choose session date"}
              aria-invalid={missingDate || undefined}
              aria-describedby={missingDate ? errorId : undefined}
            >
              <CalendarDays size={17} aria-hidden="true" />
              <span>{date ? formatDate.format(date) : "Choose a date"}</span>
              <ChevronDown size={14} aria-hidden="true" />
            </Popover.Trigger>
            <Popover.Portal container={container}>
              <Popover.Content className="calendar-popover session-calendar" aria-label="Choose a session date" align="start" sideOffset={8} collisionPadding={10}>
                <DayPicker mode="single" required selected={date} defaultMonth={date} onSelect={choose} autoFocus />
                <div className="calendar-actions">
                  <span>Session date</span>
                  <button type="button" onClick={() => choose(new Date())}>Today</button>
                </div>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        </div>
        <label>
          Time
          <input type="time" {...timeField} required />
        </label>
      </div>
      {missingDate && <p id={errorId} role="alert">Choose a session date.</p>}
    </fieldset>
  );
}

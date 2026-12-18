"use client";

import * as Popover from "@radix-ui/react-popover";
import { CalendarDays } from "lucide-react";
import { useState } from "react";
import { DayPicker } from "react-day-picker";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

export function ScheduleDatePicker({
  value,
  onChange,
}: {
  value: Date | undefined;
  onChange: (value: Date | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  function choose(date: Date | undefined) {
    onChange(date);
    setOpen(false);
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="calendar-trigger" data-filtered={Boolean(value)}>
        <CalendarDays size={16} aria-hidden="true" />
        <span>{value ? dateFormat.format(value) : "All dates"}</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="calendar-popover" aria-label="Filter by date" align="end" sideOffset={8} collisionPadding={8}>
          <DayPicker
            mode="single"
            selected={value}
            defaultMonth={value}
            onSelect={choose}
            autoFocus
          />
          <div className="calendar-actions">
            <button type="button" onClick={() => choose(new Date())}>Today</button>
            <button type="button" onClick={() => choose(undefined)}>Clear date</button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

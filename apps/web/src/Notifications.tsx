import { useState } from "react";
import { Bell, X } from "lucide-react";
import { Button } from "./ui/button";
import type { Command } from "./commands";
import type { Library } from "./library";
import { upcomingReminders } from "./home-model";

/** The bell in the corner. Lists weekly reminders so they can be cancelled. */
export function Notifications({
  library,
  now,
  dispatch,
}: {
  library: Library;
  now: Date;
  dispatch: (command: Command) => void;
}) {
  const [open, setOpen] = useState(false);
  const reminders = upcomingReminders(library, now);
  return (
    <div className="os-bell">
      <button
        type="button"
        className="glass"
        aria-expanded={open}
        aria-label={`Reminders, ${reminders.length}`}
        onClick={() => setOpen(!open)}
      >
        <Bell aria-hidden="true" />
        {reminders.length > 0 && <span className="badge">{reminders.length}</span>}
      </button>
      {open && (
        <section className="os-popover glass" aria-label="Reminders">
          <h2>Reminders</h2>
          {reminders.length ? (
            <ul>
              {reminders.map(({ reminder, name, when }) => (
                <li key={reminder.id + ":" + reminder.day + ":" + reminder.minute}>
                  <span>
                    <strong>{name}</strong>
                    <span>{when}</span>
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-lg"
                    aria-label={`Cancel ${name} reminder, ${when}`}
                    onClick={() => dispatch({ type: "cancel", id: reminder.id })}
                  >
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p>Nothing scheduled. Try “Show Water every Monday at 9am”.</p>
          )}
        </section>
      )}
    </div>
  );
}

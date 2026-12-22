import "./event-detail.css";

interface EventWhenProps {
  /** "Domingo", "27", "dic". */
  day: { weekday: string; day: string; month: string };
  /** "16:00". */
  start: string;
  /** "00:00", si se sabe cuándo termina. */
  end?: string | null;
  /** Todo junto, para el lector de pantalla. */
  label: string;
}

/**
 * Cuándo es: el día y la hora en dos círculos que se tocan, y donde se tocan se prende la luz. Es el símbolo de root
 * (Identidad Visual, Dirección B: "dos que se juntan"), no un adorno: no usarlo para otra cosa en esta pantalla.
 */
export function EventWhen({ day, start, end, label }: EventWhenProps) {
  const [hour, minutes] = start.split(":");
  return (
    <div className="event-when">
      <p className="sr-only">{label}</p>
      <svg viewBox="0 0 350 190" aria-hidden="true" className="block w-full">
        <circle cx="95" cy="95" r="95" fill="#F5F5F7" />
        <circle cx="255" cy="95" r="95" fill="#F5F5F7" />
        <path d="M175 43.8A95 95 0 0 1 175 146.2A95 95 0 0 1 175 43.8Z" fill="#D4FF00" />
      </svg>
      <div aria-hidden="true" className="event-when__side left-0">
        <span className="event-when__small">{day.weekday}</span>
        <span className="event-when__big font-display">{day.day}</span>
        <span className="event-when__small">{day.month}</span>
      </div>
      <div aria-hidden="true" className="event-when__side right-0">
        <span className="event-when__small">Puertas</span>
        <span className="event-when__big font-display">
          {hour}
          <sup>{minutes}</sup>
        </span>
        <span className="event-when__small">{end ? `a ${end}` : "h"}</span>
      </div>
    </div>
  );
}

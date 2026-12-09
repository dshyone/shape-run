import { useEffect, useState } from 'react';
import { toastDuration, toastText } from '../lib/messages';

interface Props {
  message: string;
  /** true while something else (the loading card) is already telling the user what is happening */
  suppressed: boolean;
}

/**
 * Status messages where the user is looking. On a phone the control panel sits below the map, so a message written
 * there is easily off-screen; this bar is fixed to the bottom of the screen. It fades after a few seconds (the same
 * message stays in the panel) and can be dismissed. On larger screens it is hidden visually but still announces
 * each message to screen readers, which the panel's status line does not.
 */
export function Snackbar({ message, suppressed }: Props) {
  const [text, setText] = useState('');

  useEffect(() => {
    const next = toastText(message, suppressed);
    setText(next);
    if (!next) return;
    const id = setTimeout(() => setText(''), toastDuration(next));
    return () => clearTimeout(id);
  }, [message, suppressed]);

  return (
    <div className={`snackbar${text ? ' is-open' : ''}`} role="status" aria-live="polite">
      <span className="snackbar-text">{text}</span>
      {text && (
        <button type="button" className="snackbar-close" aria-label="Dismiss message" onClick={() => setText('')}>
          ×
        </button>
      )}
    </div>
  );
}

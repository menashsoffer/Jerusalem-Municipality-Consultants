import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { FileDrop } from '../components/file-drop.tsx';

const file = (name: string) => new File(['x'], name, { type: 'text/csv' });

function show() {
  const onFile = vi.fn();
  render(
    <FileDrop onFile={onFile}>
      <input type="file" aria-label="קובץ" />
    </FileDrop>,
  );
  const input = screen.getByLabelText<HTMLInputElement>('קובץ');
  // jsdom takes only a FileList it made itself; a browser takes the one that was dropped.
  Object.defineProperty(input, 'files', { writable: true, value: null });
  const zone = input.parentElement;
  if (!zone) throw new Error('no drop zone');
  return { onFile, input, zone };
}
// jsdom has no DragEvent, so the element the pointer moved to is set by hand.
const leave = (zone: HTMLElement, to: HTMLElement) => {
  const event = createEvent.dragLeave(zone);
  Object.defineProperty(event, 'relatedTarget', { value: to });
  fireEvent(zone, event);
};
const dragged = (...files: File[]) => ({ dataTransfer: { types: ['Files'], files } });

afterEach(cleanup);

describe('dropping a file on the import screen', () => {
  it('takes the dropped file and shows it in the field', () => {
    const { onFile, input, zone } = show();
    const one = file('ספקים.csv');
    fireEvent.dragOver(zone, dragged());
    expect(zone.dataset.over).toBe('true');
    fireEvent.drop(zone, dragged(one));
    expect(onFile).toHaveBeenCalledWith(one);
    expect(input.files).toEqual([one]);
    expect(zone.dataset.over).toBeUndefined();
  });

  it('refuses several files together and says why', () => {
    const { onFile, zone } = show();
    fireEvent.drop(zone, dragged(file('a.csv'), file('b.csv')));
    expect(onFile).not.toHaveBeenCalled();
    expect(screen.getByText('אפשר לקלוט קובץ אחד בכל פעם.')).toBeDefined();
  });

  it('leaves dragged text to the browser', () => {
    const { onFile, zone } = show();
    const text = { dataTransfer: { types: ['text/plain'], files: [] } };
    for (const event of [createEvent.dragOver(zone, text), createEvent.drop(zone, text)]) {
      fireEvent(zone, event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(onFile).not.toHaveBeenCalled();
  });

  it('drops the highlight when the file leaves the zone', () => {
    const { zone, input } = show();
    fireEvent.dragOver(zone, dragged());
    leave(zone, input);
    expect(zone.dataset.over).toBe('true');
    leave(zone, document.body);
    expect(zone.dataset.over).toBeUndefined();
  });
});

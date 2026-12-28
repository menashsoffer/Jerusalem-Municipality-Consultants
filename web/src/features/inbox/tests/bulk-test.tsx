// Deciding several waiting items together (#517): what is marked, what is sent and what is said.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLoaderData } from 'react-router';

const calls = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../../../data/api.ts', () => ({ api: calls.api }));

import { DataError } from '../../../data/client.ts';
import type { Inbox as InboxData, InboxItem } from '../api/inbox.ts';
import { Inbox } from '../components/inbox.tsx';
import { summary } from '../model/bulk.ts';

beforeEach(() => {
  calls.api.mockReset();
  // jsdom has no native dialog methods.
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.open = true;
    },
    close(this: HTMLDialogElement) {
      this.open = false;
    },
  });
});
afterEach(cleanup);

const item = (id: string, over: Partial<InboxItem> = {}): InboxItem => ({
  type: 'kind',
  id,
  name: `ספק ${id}`,
  what: 'company',
  value: null,
  since: '2026-10-12T06:00:00+00:00',
  registered: null,
  registrar_status: null,
  bulk: true,
  ...over,
});
const identifier = (id: string) =>
  item(id, {
    type: 'identifier',
    value: '512345678',
    registered: `ספק ${id} בע"מ`,
    registrar_status: 'פעילה',
  });

/** The screen over a server list that the test may change between two loads. */
async function show(server: { items: InboxItem[] }) {
  const Screen = () => <Inbox inbox={useLoaderData<InboxData>()} />;
  const loader = () => ({ types: ['identifier', 'kind'], items: server.items });
  const router = createMemoryRouter([{ path: '/', element: <Screen />, loader }]);
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { name: 'ממתין לטיפול' });
}
const mark = (name: RegExp) => screen.getByRole<HTMLInputElement>('checkbox', { name });
const press = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }));
};
const confirm = (name: string) => {
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.click(dialog.getByRole('button', { name }));
};

describe('deciding together', () => {
  it('marks nothing at first and offers a checkbox only where it is allowed', async () => {
    await show({ items: [item('א'), item('ב', { bulk: false })] });
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    expect(mark(/ספק א/).checked).toBe(false);
    expect(screen.queryByRole('checkbox', { name: /ספק ב/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'אישור' })).toBeNull();
  });

  it('has no bar when nothing may be decided together', async () => {
    await show({ items: [item('א', { bulk: false })] });
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('marks all that is shown, not what "עוד" still hides', async () => {
    await show({ items: Array.from({ length: 80 }, (_, i) => item(String(i))) });
    fireEvent.click(mark(/סימון הכל \(6\)/));
    expect(screen.getByRole('checkbox', { name: '6 סומנו' })).toBeDefined();
    fireEvent.click(mark(/ספק 0/));
    expect(mark(/5 סומנו/).indeterminate).toBe(true);
    press('עוד 74');
    press('עוד 49');
    fireEvent.click(mark(/5 סומנו/));
    expect(mark(/50 סומנו/)).toBeDefined();
    expect(mark(/ספק 55/).disabled).toBe(true);
    expect(screen.getByText('עד 50 בפעם אחת')).toBeDefined();
    fireEvent.click(mark(/50 סומנו/));
    expect(screen.queryByRole('button', { name: 'אישור' })).toBeNull();
  });

  it('moves between checkboxes with the arrow keys', async () => {
    await show({ items: [item('א'), item('ב', { bulk: false }), item('ג')] });
    mark(/ספק א/).focus();
    fireEvent.keyDown(mark(/ספק א/), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(mark(/ספק ג/));
    fireEvent.keyDown(mark(/ספק ג/), { key: 'ArrowUp' });
    fireEvent.keyDown(mark(/ספק א/), { key: 'Enter' });
    expect(document.activeElement).toBe(mark(/ספק א/));
  });

  it('confirms with the evidence, sends one request per type and says what happened', async () => {
    const server = { items: [identifier('א'), item('ב'), item('ג')] };
    await show(server);
    calls.api.mockImplementation(({ body }: { body: { type: string } }) => {
      server.items = [item('ג')];
      const outcome = body.type === 'kind' ? 'done' : 'already_decided';
      return Promise.resolve({ results: [{ outcome }] });
    });
    fireEvent.click(mark(/ספק א/));
    fireEvent.click(mark(/ספק ב/));
    expect(calls.api).not.toHaveBeenCalled();
    press('אישור');
    const dialog = screen.getByRole('dialog', { name: 'לאשר 2 פריטים?' });
    expect(dialog.textContent).toContain('ברשם: ספק א בע"מ · פעילה');
    expect(dialog.textContent).toContain('נחשב מאומת, כל עוד יש מנהל מערכת יחיד');
    confirm('אישור');
    const status = await screen.findByRole('status');
    expect(status.textContent).toBe('אושר פריט אחד.כבר טופלו: 1');
    expect(calls.api.mock.calls.map(([call]) => call as unknown)).toEqual([
      {
        path: 'admin-queues/inbox/decide',
        body: { type: 'identifier', ids: ['א'], accept: true },
      },
      { path: 'admin-queues/inbox/decide', body: { type: 'kind', ids: ['ב'], accept: true } },
    ]);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    await waitFor(() => {
      expect(document.activeElement?.contains(status)).toBe(true);
    });
  });

  it('keeps the dialog open with the reason when the request fails', async () => {
    await show({ items: [item('א')] });
    calls.api.mockRejectedValue(new DataError(403));
    fireEvent.click(mark(/ספק א/));
    press('דחייה');
    expect(screen.getByRole('dialog').textContent).toContain('לא יוצע שוב');
    confirm('דחייה');
    const alert = await within(screen.getByRole('dialog')).findByRole('alert');
    expect(alert.textContent).not.toBe('');
    expect(mark(/ספק א/).checked).toBe(true);
  });
});

describe('the summary', () => {
  it('counts what succeeded and explains what did not', () => {
    expect(summary(true, ['done', 'done'])).toEqual({
      tone: 'success',
      title: 'אושרו 2 פריטים.',
      detail: '',
    });
    expect(summary(false, ['done']).title).toBe('נדחה פריט אחד.');
    expect(summary(true, ['sent']).detail).toBe('1 נשלחו לאישור מנהל');
    expect(summary(true, ['one_by_one', 'taken', 'failed'])).toEqual({
      tone: 'warning',
      title: 'אף פריט לא השתנה.',
      detail: 'צריך לבדוק אחד אחד: 1 · המזהה שייך לספק אחר: 1 · לא נשמרו, אפשר לנסות שוב: 1',
    });
  });
});

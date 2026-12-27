// While מנש works on an answer the logo stripe flows, on whichever screen the user is.
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';

import { AssistantChat } from '../../features/assistant/assistant-chat.tsx';
import type { Reply } from '../../features/assistant/api/ask.ts';
import { Layout } from '../layout.tsx';

const answer = vi.hoisted(() => ({ send: (): void => undefined }));
vi.mock('../../features/assistant/api/ask.ts', () => ({
  MAX_QUESTION_LENGTH: 500,
  ask: () =>
    new Promise<Reply>((resolve) => {
      answer.send = () => {
        resolve({ ok: true, text: 'תשובה' });
      };
    }),
}));

afterEach(cleanup);

it('makes the logo stripe flow from the question until the answer', async () => {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <Layout />,
        children: [{ path: 'catalog', element: <AssistantChat /> }],
      },
    ],
    { initialEntries: ['/catalog'] },
  );
  render(<RouterProvider router={router} />);
  const busy = () => document.querySelector('.shell-stripe')?.hasAttribute('data-busy');
  expect(busy()).toBe(false);
  fireEvent.change(screen.getByLabelText('השאלה שלך'), { target: { value: 'שאלה' } });
  fireEvent.click(screen.getByRole('button', { name: 'שליחה' }));
  expect(busy()).toBe(true);
  act(() => {
    answer.send();
  });
  expect(await screen.findByText('תשובה')).toBeTruthy();
  expect(busy()).toBe(false);
});

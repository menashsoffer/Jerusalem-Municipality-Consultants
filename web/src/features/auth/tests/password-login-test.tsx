import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import * as rpc from '../../../data/rpc.ts';
import * as site from '../../../data/site.ts';
import { passwordSignIn, WRONG_PASSWORD } from '../api/session.ts';
import { PasswordLogin, PasswordLoginToggle } from '../components/password-login.tsx';

function form(email: string | null, password: string | null): FormData {
  const data = new FormData();
  if (email !== null) data.set('email', email);
  if (password !== null) data.set('password', password);
  return data;
}

function grant(): Response {
  const body = { access_token: 'token', expires_in: 3600, refresh_token: 'refresh' };
  return new Response(JSON.stringify(body), { status: 200 });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('password sign-in', () => {
  it('asks for both fields without a request', async () => {
    const send = vi.spyOn(site, 'passwordGrant');
    expect(await passwordSignIn('', form('a@x.test', null))).toBe('יש להזין דוא״ל וסיסמה.');
    expect(await passwordSignIn('', form('not-an-email', 'secret'))).toBe('יש להזין דוא״ל וסיסמה.');
    expect(send).not.toHaveBeenCalled();
  });

  it('says the address or password is wrong when Supabase refuses them', async () => {
    vi.spyOn(site, 'passwordGrant').mockResolvedValue(new Response('{}', { status: 400 }));
    expect(await passwordSignIn('', form('a@x.test', 'bad'))).toBe(WRONG_PASSWORD);
  });

  it('keeps the session and reloads the page after a good password', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const send = vi.spyOn(site, 'passwordGrant').mockResolvedValue(grant());
    const adopt = vi.spyOn(rpc.getKeeper(), 'adopt');
    expect(await passwordSignIn('', form(' a@x.test ', 'secret'))).toBe('');
    expect(send).toHaveBeenCalledWith('a@x.test', 'secret');
    expect(adopt).toHaveBeenCalledWith(expect.objectContaining({ token: 'token' }));
  });

  it('asks to try again when the server or the network fails', async () => {
    const send = vi.spyOn(site, 'passwordGrant');
    send.mockResolvedValueOnce(new Response(null, { status: 500 }));
    send.mockRejectedValueOnce(new Error('offline'));
    for (let i = 0; i < 2; i += 1) {
      expect(await passwordSignIn('', form('a@x.test', 'secret'))).toBe(
        'לא ניתן להתחבר כעת. יש לנסות שוב.',
      );
    }
  });

  it('shows the error from the form', async () => {
    vi.spyOn(site, 'passwordGrant').mockResolvedValue(new Response('{}', { status: 400 }));
    const { container } = render(<PasswordLogin />);
    await userEvent.type(screen.getByRole('textbox', { name: /דוא״ל/ }), 'a@x.test');
    const password = container.querySelector<HTMLInputElement>('input[name="password"]');
    if (!password) throw new Error('no password field');
    await userEvent.type(password, 'bad');
    await userEvent.click(screen.getByRole('button', { name: 'כניסה' }));
    expect((await screen.findByRole('alert')).textContent).toBe(WRONG_PASSWORD);
  });

  it('mounts the form only when the fold is opened', async () => {
    const { container } = render(<PasswordLoginToggle />);
    expect(screen.queryByRole('form', { name: 'כניסה עם סיסמה' })).toBeNull();
    const details = container.querySelector('details');
    if (!details) throw new Error('no fold');
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    expect(await screen.findByRole('form', { name: 'כניסה עם סיסמה' })).toBeTruthy();
  });
});

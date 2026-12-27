// Moving between guide screens (issue #504): the next screen slides in from the end of the line
// and going back slides the other way. The direction is on the root element while the browser
// takes its pictures of the two screens, because the view transition is drawn there.
import { useLayoutEffect, useRef } from 'react';
import { NavigationType, useLocation, useNavigationType } from 'react-router';

/** Link state of a link that goes back, such as "חזרה". */
export const GOING_BACK = { guideBack: true } as const;

function goesBack(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'guideBack' in state;
}

/** Sets the direction and moves the focus to the heading of the new screen. */
export function useWalkMotion(screen: string) {
  const type = useNavigationType();
  const { state } = useLocation() as { state: unknown };
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(screen);
  const back = type === NavigationType.Pop || goesBack(state);
  useLayoutEffect(() => {
    document.documentElement.dataset.guideMove = back ? 'back' : 'forward';
    if (shown.current !== screen) heading.current?.focus({ preventScroll: true });
    shown.current = screen;
    return () => {
      delete document.documentElement.dataset.guideMove;
    };
  }, [screen, back]);
  return heading;
}

const prefix = 'innoskill.guidance-hint.';

export function isGuidanceHintSuppressed(phase: string): boolean {
  try {
    return window.localStorage.getItem(`${prefix}${phase}`) === '1';
  } catch {
    return false;
  }
}

export function setGuidanceHintSuppressed(phase: string, suppressed: boolean) {
  try {
    if (suppressed) window.localStorage.setItem(`${prefix}${phase}`, '1');
    else window.localStorage.removeItem(`${prefix}${phase}`);
  } catch {
    // Storage restrictions must not prevent the user from using an entry point.
  }
}

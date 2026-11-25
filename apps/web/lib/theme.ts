// Light or Dark on this phone (D173), and the browser bar's colour to match.
// The paper colours are the same as --paper in styles/tokens.css, which
// test/unit/colours.test.ts checks.

export const PAPER = { light: '#f4efe6', dark: '#0e1424' } as const;

export const COLOURS_KEY = 'prepenny-colours';

export type ColourChoice = 'phone' | 'light' | 'dark';

/**
 * Runs before the page is drawn: picks Light or Dark when the person chose one
 * on the More screen, so the colours never flash, and sets the browser bar to
 * the same paper colour once the page's tags are there. Our own fixed script,
 * with no data in it.
 */
export const coloursScript = `(function(){try{var c=localStorage.getItem('${COLOURS_KEY}');if(c!=='light'&&c!=='dark')return;document.documentElement.dataset.theme=c;var p=c==='dark'?'${PAPER.dark}':'${PAPER.light}';document.addEventListener('DOMContentLoaded',function(){document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute('content',p)})})}catch(e){}})()`;

/** Applies a choice now: the colours and the browser bar. */
export function applyColours(choice: ColourChoice) {
  const root = document.documentElement;
  if (choice === 'phone') delete root.dataset.theme;
  else root.dataset.theme = choice;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const own = meta.media.includes('dark') ? PAPER.dark : PAPER.light;
    meta.content = choice === 'phone' ? own : PAPER[choice];
  }
}

/** Tells the switch on Home and the choice on More that the colours changed, so both stay the same (step 4n-2, D627). */
export const COLOURS_EVENT = 'prepenny-colours';

/** This phone's choice: match the phone, unless Light or Dark was chosen. */
export function storedColours(): ColourChoice {
  try {
    const value = localStorage.getItem(COLOURS_KEY);
    return value === 'light' || value === 'dark' ? value : 'phone';
  } catch {
    return 'phone';
  }
}

/** Keeps a choice on this phone and applies it now. */
export function chooseColours(choice: ColourChoice) {
  applyColours(choice);
  try {
    if (choice === 'phone') localStorage.removeItem(COLOURS_KEY);
    else localStorage.setItem(COLOURS_KEY, choice);
  } catch {
    // The choice still applies until the app is closed.
  }
  window.dispatchEvent(new Event(COLOURS_EVENT));
}

/**
 * The choice showing now: Light or Dark when one is applied, otherwise
 * matching the phone. Read from the page, not from storage, so it's right even
 * when the browser won't keep anything (D703).
 */
export function showingColours(): ColourChoice {
  const theme = document.documentElement.dataset.theme;
  return theme === 'light' || theme === 'dark' ? theme : 'phone';
}

/** Whether the colours showing now are dark: the choice, or the phone's own when it matches the phone. */
export function showingDark(): boolean {
  const choice = showingColours();
  if (choice !== 'phone') return choice === 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/** Another tab changed the choice: apply it here too, so the colours and the switch agree. */
export function followOtherTab(event: StorageEvent) {
  if (event.key === COLOURS_KEY || event.key === null) applyColours(storedColours());
}

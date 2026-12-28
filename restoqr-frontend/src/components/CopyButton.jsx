import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from './ui/index.js';

async function writeText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older or non-secure contexts: the selection trick.
    try {
      const box = document.createElement('textarea');
      box.value = text;
      box.setAttribute('readonly', '');
      box.className = 'sr-only';
      document.body.appendChild(box);
      box.select();
      const ok = document.execCommand('copy');
      box.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/**
 * Copies `value` to the clipboard. `label` is the words on (or the accessible name of) the button, `copiedLabel` what it says for
 * two seconds afterwards; the change is announced politely. `compact` makes it an icon-only 44 px button (it still gets `label`
 * as its name). The value is only ever written to the clipboard, never shown by this component.
 */
export default function CopyButton({ value, label, copiedLabel, compact = false, variant = 'secondary', size = 'md', className }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    if (!(await writeText(value))) return;
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  }

  const Glyph = copied ? Check : Copy;
  return (
    <>
      <Button
        variant={compact ? 'ghost' : variant}
        icon={compact}
        size={size}
        aria-label={compact ? label : undefined}
        title={compact ? label : undefined}
        onClick={copy}
        className={className}
      >
        <Glyph aria-hidden="true" className={copied ? 'size-5 text-success' : 'size-5'} />
        {!compact && (copied ? copiedLabel : label)}
      </Button>
      <span role="status" className="sr-only">
        {copied ? copiedLabel : ''}
      </span>
    </>
  );
}

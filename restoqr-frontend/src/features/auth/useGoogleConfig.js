import { useEffect, useState } from 'react';
import { googleConfig } from '../../lib/googleAuth.js';

/** `undefined` while loading, `null` when it cannot be read, else `{ enabled, firebase, turnstileSiteKey }`. */
export default function useGoogleConfig() {
  const [config, setConfig] = useState(undefined);
  useEffect(() => {
    let gone = false;
    googleConfig().then(
      (c) => !gone && setConfig(c),
      () => !gone && setConfig(null),
    );
    return () => {
      gone = true;
    };
  }, []);
  return config;
}

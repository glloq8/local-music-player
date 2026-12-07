import { useCallback, useRef, useState } from 'react';

export function useLocalStorage<T>(key: string, initialValue: T) {
  const [storedValue, setStoredValue] = useState<T>(() => {
    try {
      const item = window.localStorage.getItem(key);
      return item ? (JSON.parse(item) as T) : initialValue;
    } catch (error) {
      console.error(`Erreur de lecture de la clé localStorage « ${key} » :`, error);
      return initialValue;
    }
  });

  // Keep the latest value available to the stable setter so functional updates
  // always apply on top of the current state, even from async callbacks.
  const valueRef = useRef(storedValue);
  valueRef.current = storedValue;

  const setValue = useCallback(
    (value: T | ((val: T) => T)) => {
      const nextValue =
        typeof value === 'function' ? (value as (val: T) => T)(valueRef.current) : value;

      valueRef.current = nextValue;
      setStoredValue(nextValue);

      try {
        window.localStorage.setItem(key, JSON.stringify(nextValue));
      } catch (error) {
        console.error(`Erreur d'écriture de la clé localStorage « ${key} » :`, error);
      }
    },
    [key]
  );

  return [storedValue, setValue] as const;
}

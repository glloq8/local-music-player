import { createContext, useContext, type ReactNode } from 'react';
import { Track } from '../types/music';

export interface QueueActions {
  /** Insert the track right after the one currently playing. */
  playNext: (track: Track) => void;
  /** Append the track at the end of the queue. */
  addToQueue: (track: Track) => void;
}

const QueueActionsContext = createContext<QueueActions | null>(null);

interface QueueActionsProviderProps {
  value: QueueActions;
  children: ReactNode;
}

export function QueueActionsProvider({ value, children }: QueueActionsProviderProps) {
  return (
    <QueueActionsContext.Provider value={value}>
      {children}
    </QueueActionsContext.Provider>
  );
}

export function useQueueActions(): QueueActions | null {
  return useContext(QueueActionsContext);
}

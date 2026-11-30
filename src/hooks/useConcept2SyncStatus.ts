import { createContext, useContext } from 'react';
import type { C2SyncJob, StartC2SyncJobOptions } from '../services/c2SyncJobService';

export interface Concept2SyncStatus {
    job: C2SyncJob | null;
    connected: boolean | null;
    status: string | null;
    error: string | null;
    inProgress: boolean;
    stalled: boolean;
    checking: boolean;
    starting: boolean;
    workoutRevision: number;
    startSync: (options: StartC2SyncJobOptions) => Promise<void>;
}

export const EMPTY_CONCEPT2_SYNC_STATUS: Concept2SyncStatus = {
    job: null, connected: null, status: null, error: null, inProgress: false, stalled: false,
    checking: false, starting: false, workoutRevision: 0, startSync: async () => {},
};

export const Concept2SyncContext = createContext(EMPTY_CONCEPT2_SYNC_STATUS);

export const useConcept2SyncStatus = () => useContext(Concept2SyncContext);

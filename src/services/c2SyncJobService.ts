import { supabase } from './supabase'
import { requireProductionConcept2 } from './concept2Environment'

export type C2SyncJobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'canceled'
export type C2SyncJobItemStatus =
    | 'queued'
    | 'processing'
    | 'succeeded'
    | 'skipped_existing'
    | 'skipped_filtered'
    | 'failed'

export interface StartC2SyncJobOptions {
    requestedFrom?: string | null
    requestedTo?: string | null
    mode?: 'workout_processing'
    metadata?: Record<string, unknown>
}

export interface C2SyncJob {
    id: string
    user_id: string
    status: C2SyncJobStatus
    source: 'concept2'
    requested_from: string | null
    requested_to: string | null
    started_at: string | null
    finished_at: string | null
    last_processed_at: string | null
    attempt_count: number
    error_code: string | null
    error_message: string | null
    metadata: Record<string, unknown>
    created_at: string
    updated_at: string
}

export interface C2SyncJobItem {
    id: string
    job_id: string
    user_id: string
    external_id: string
    status: C2SyncJobItemStatus
    error_code: string | null
    error_message: string | null
    started_at: string | null
    finished_at: string | null
    metadata: Record<string, unknown>
    created_at: string
    updated_at: string
}

interface StartC2SyncResponse {
    job_id: string
    status: C2SyncJobStatus
    created_at: string
}

export async function hasC2SyncConnection(userId: string) {
    const { data, error } = await supabase
        .from('user_integrations')
        .select('user_id')
        .eq('user_id', userId)
        .not('concept2_token', 'is', null)
        .maybeSingle()

    if (error) throw error
    return data !== null
}

export async function startC2SyncJob(userId: string, options: StartC2SyncJobOptions = {}) {
    requireProductionConcept2();
    const { data: { session }, error: sessionError } = await supabase.auth.getSession()
    if (sessionError) throw sessionError
    if (session?.user.id !== userId) throw new Error('Your session changed. Sign in to sync Concept2.')

    const { data, error } = await supabase.functions.invoke<StartC2SyncResponse>('start-c2-sync', {
        headers: { Authorization: `Bearer ${session.access_token}` },
        body: {
            requested_from: options.requestedFrom ?? null,
            requested_to: options.requestedTo ?? null,
            mode: options.mode ?? 'workout_processing',
            metadata: options.metadata ?? {},
        },
    })

    if (error) {
        throw error
    }

    if (!data) {
        throw new Error('Failed to start Concept2 sync job.')
    }

    return data
}

export async function getC2SyncJob(jobId: string) {
    const { data, error } = await supabase
        .from('c2_sync_jobs')
        .select('*')
        .eq('id', jobId)
        .single()

    if (error) {
        throw error
    }

    return data as C2SyncJob
}

export async function getLatestC2SyncJob(userId: string, { automaticOnly = false } = {}) {
    let query = supabase
        .from('c2_sync_jobs')
        .select('*')
        .eq('user_id', userId)
        .eq('source', 'concept2')

    if (automaticOnly) query = query.contains('metadata', { automatic: true })

    const { data, error } = await query
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

    if (error) {
        throw error
    }

    return data as C2SyncJob | null
}

export async function getRecentFailedC2SyncJobs(limit = 10) {
    const { data, error } = await supabase
        .from('c2_sync_jobs')
        .select('*')
        .eq('source', 'concept2')
        .eq('status', 'failed')
        .order('created_at', { ascending: false })
        .limit(limit)

    if (error) {
        throw error
    }

    return (data ?? []) as C2SyncJob[]
}

export async function getC2SyncJobItems(jobId: string, status?: C2SyncJobItemStatus) {
    let query = supabase
        .from('c2_sync_job_items')
        .select('*')
        .eq('job_id', jobId)
        .order('created_at', { ascending: true })

    if (status) {
        query = query.eq('status', status)
    }

    const { data, error } = await query

    if (error) {
        throw error
    }

    return (data ?? []) as C2SyncJobItem[]
}

export async function getFailedC2SyncJobItems(jobId: string) {
    return getC2SyncJobItems(jobId, 'failed')
}

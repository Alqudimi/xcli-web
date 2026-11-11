'use client'

/**
 * XCli dashboard — single-route SPA. The active view lives in local
 * state; the job detail sheet can be deep-opened from the overview.
 */
import { useCallback, useState } from 'react'
import { AppShell, type ViewKey } from '@/components/shell'
import { OverviewView, RecentJobsList } from '@/components/views/overview-view'
import { JobsView } from '@/components/views/jobs-view'
import { PostsView } from '@/components/views/posts-view'
import { AccountsView } from '@/components/views/accounts-view'
import { SafetyView } from '@/components/views/safety-view'
import { LogsView } from '@/components/views/logs-view'
import { SettingsView } from '@/components/views/settings-view'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useJobs } from '@/hooks/use-engine'

export default function Home() {
  const [view, setView] = useState<ViewKey>('overview')
  const [openJobId, setOpenJobId] = useState<string | null>(null)

  const openJob = useCallback((jobId: string) => {
    setView('jobs')
    setOpenJobId(jobId)
  }, [])

  return (
    <AppShell active={view} onNavigate={setView}>
      {view === 'overview' && (
        <div className="space-y-6">
          <OverviewView onOpenJob={openJob} />
          <RecentJobsCard onOpenJob={openJob} />
        </div>
      )}
      {view === 'jobs' && <JobsView openJobId={openJobId} onOpenJob={setOpenJobId} />}
      {view === 'posts' && <PostsView />}
      {view === 'accounts' && <AccountsView />}
      {view === 'safety' && <SafetyView />}
      {view === 'logs' && <LogsView />}
      {view === 'settings' && <SettingsView />}
    </AppShell>
  )
}

function RecentJobsCard({ onOpenJob }: { onOpenJob: (id: string) => void }) {
  const jobs = useJobs(1)
  return (
    <Card className="py-0">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">أحدث الوظائف</CardTitle>
      </CardHeader>
      <CardContent className="px-0 pb-0">
        {jobs.isLoading ? null : (
          <RecentJobsList jobs={(jobs.data?.items ?? []).slice(0, 6)} onOpenJob={onOpenJob} />
        )}
      </CardContent>
    </Card>
  )
}

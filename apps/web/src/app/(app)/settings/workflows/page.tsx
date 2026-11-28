import type { Metadata } from 'next'
import { deleteConfiguration, saveConfiguration } from '../../../../server/actions/settings/configuration'
import { requireRole } from '../../../../server/auth/context'
import { SettingsForm, SettingsPage } from '../settings-shell'
import { WorkflowEditor } from './workflow-editor'
import { catalogFor } from '../../../../i18n/locale'
import { WORKFLOW_COPY } from '../../../../i18n/workflow-copy'
import { loadWorkspaceLocale } from '../../../../server/queries/work/read-models'
import { loadWorkflowCatalog } from '../../../../server/queries/settings/workflows'
import { loadRequirementOptions } from '../../../../server/queries/settings/stage-requirements'

export const metadata: Metadata = { title: 'Workflows' }
export const dynamic = 'force-dynamic'

export default async function WorkflowsSettingsPage() {
  const context = await requireRole('owner', 'manager')
  const copy = catalogFor(WORKFLOW_COPY, await loadWorkspaceLocale())
  const workflows = await loadWorkflowCatalog(context)
  return (
    <SettingsPage title={copy.pageTitle} description={copy.pageDescription} roles={['owner', 'manager']}>
      <SettingsForm>
        <p className="text-sm text-muted-foreground">{copy.intro}</p>
        <WorkflowEditor
          workflows={workflows}
          action={saveConfiguration}
          deleteAction={deleteConfiguration}
          requirementOptions={await loadRequirementOptions()}
        />
      </SettingsForm>
    </SettingsPage>
  )
}

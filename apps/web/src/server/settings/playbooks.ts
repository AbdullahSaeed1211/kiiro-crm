import type { PlaybookDeps } from '@ops/module-work'
import type { ProductContext } from '../auth/context'

// Playbooks live on the tenant settings global; writes run as the system after the use case checks the role.
export function playbookDeps(context: ProductContext): PlaybookDeps {
  return {
    actor: context.actor,
    store: {
      load: async () => {
        const settings = await context.payload.findGlobal({
          slug: 'settings',
          depth: 0,
          overrideAccess: false,
          req: context.req,
        })
        return Reflect.get(settings, 'playbooks')
      },
      save: async (playbooks) => {
        await context.payload.updateGlobal({
          slug: 'settings',
          data: { playbooks: [...playbooks] },
          overrideAccess: true,
          req: context.req,
        })
      },
    },
  }
}

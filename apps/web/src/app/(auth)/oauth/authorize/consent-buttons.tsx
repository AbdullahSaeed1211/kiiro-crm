'use client'

import { Button } from '@ops/ui/components/ui/button'
import { useFormStatus } from 'react-dom'

/** Allow and Deny; both lock while the decision is sent so it cannot be submitted twice. */
export function ConsentButtons({ approve, deny }: Readonly<{ approve: string; deny: string }>) {
  const { pending } = useFormStatus()
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button type="submit" name="decision" value="deny" variant="outline" size="lg" disabled={pending}>
        {deny}
      </Button>
      <Button type="submit" name="decision" value="approve" size="lg" disabled={pending} autoFocus>
        {approve}
      </Button>
    </div>
  )
}

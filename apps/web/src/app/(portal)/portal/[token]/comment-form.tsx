'use client'

import { Button } from '@ops/ui/components/ui/button'
import { Textarea } from '@ops/ui/components/ui/textarea'
import { useRouter } from 'next/navigation'
import { useRef, useState, useTransition } from 'react'
import { PORTAL_APPROVAL_COPY } from '../../../../i18n/client-approval-copy'
import { catalogFor, fill } from '../../../../i18n/locale'
import { useLocale } from '../../../../i18n/locale-context'
import { commentOnApproval } from '../../../../server/actions/work/portal-approval'

/** Posts one comment at a time on a deliverable or content item, then reloads so the thread shows it. */
export function CommentForm({
  token,
  kind,
  itemId,
}: Readonly<{ token: string; kind: 'deliverable' | 'content'; itemId: string }>) {
  const copy = catalogFor(PORTAL_APPROVAL_COPY, useLocale())
  const router = useRouter()
  const [body, setBody] = useState('')
  const [message, setMessage] = useState('')
  const [pending, startPost] = useTransition()
  const sending = useRef(false)
  const post = () => {
    if (sending.current || body.trim() === '') return
    sending.current = true
    startPost(async () => {
      const result = await commentOnApproval({ token, kind, itemId, body })
      sending.current = false
      if (result.ok) setBody('')
      setMessage(result.ok ? copy.commentSaved : failure(result.error, copy.rateLimited))
      if (result.ok) router.refresh()
    })
  }
  return (
    <form
      className="grid gap-2 print:hidden"
      onSubmit={(event) => {
        event.preventDefault()
        post()
      }}
    >
      <label htmlFor={`comment-${itemId}`} className="text-sm font-medium">
        {copy.commentLabel}
      </label>
      <Textarea
        id={`comment-${itemId}`}
        value={body}
        required
        maxLength={2000}
        rows={3}
        onChange={(event) => {
          setBody(event.target.value)
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="outline" size="sm" disabled={pending || body.trim() === ''}>
          {pending ? copy.saving : copy.commentSend}
        </Button>
        {message === '' ? null : (
          <p className="text-sm text-muted-foreground" role="status">
            {message}
          </p>
        )}
      </div>
    </form>
  )
}

function failure(
  error: { readonly code: string; readonly message: string; readonly retryAfterSeconds?: number },
  rateLimited: string,
) {
  return error.code === 'RATE_LIMITED' ? fill(rateLimited, { seconds: error.retryAfterSeconds ?? 60 }) : error.message
}

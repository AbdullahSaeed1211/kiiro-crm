'use client'

import type { ApprovalComment } from '@ops/module-work'
import { Button } from '@ops/ui/components/ui/button'
import { Textarea } from '@ops/ui/components/ui/textarea'
import { useEffect, useState } from 'react'
import { AGENCY_WORK_COPY } from '../../i18n/agency-work-copy'
import { catalogFor } from '../../i18n/locale'
import { useLocale } from '../../i18n/locale-context'
import { listThread, postThreadComment } from '../../server/actions/work/approval-comments'

/** The comment thread of one deliverable or content item, shared with the client's portal. */
function ApprovalThread({ subject, subjectId }: Readonly<{ subject: 'deliverable' | 'content'; subjectId: string }>) {
  const locale = useLocale()
  const copy = catalogFor(AGENCY_WORK_COPY, locale)
  const [comments, setComments] = useState<readonly ApprovalComment[] | null>(null)
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  useEffect(() => {
    let live = true
    void listThread(subject, subjectId).then((result) => {
      if (!live) return
      if (result.ok) setComments(result.data)
      else setError(copy.commentLoadError)
    })
    return () => {
      live = false
    }
  }, [subject, subjectId, copy.commentLoadError])
  async function post() {
    setPending(true)
    const result = await postThreadComment({ subject, subjectId, body })
    setPending(false)
    setError(result.ok ? '' : result.error.message)
    if (!result.ok) return
    setBody('')
    setComments((current) => [...(current ?? []), result.data])
  }
  return (
    <section className="grid gap-2 border-t pt-3" aria-label={copy.commentsTitle}>
      <h4 className="text-sm font-medium">{copy.commentsTitle}</h4>
      {comments?.length === 0 ? <p className="text-sm text-muted-foreground">{copy.commentNone}</p> : null}
      <ul className="grid gap-2">
        {(comments ?? []).map((comment) => (
          <li key={comment.id} className="grid gap-0.5 rounded-md bg-muted/40 p-2 text-sm">
            <span className="text-xs text-muted-foreground">
              {comment.side === 'client' ? `${comment.authorName} (${copy.commentClientTag})` : comment.authorName} ·{' '}
              {new Date(comment.createdAt).toLocaleString(locale === 'es' ? 'es-ES' : 'en-US')}
            </span>
            <p className="whitespace-pre-line break-words">{comment.body}</p>
          </li>
        ))}
      </ul>
      <form
        className="grid gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          void post()
        }}
      >
        <Textarea
          aria-label={copy.commentLabel}
          value={body}
          rows={2}
          maxLength={2000}
          disabled={pending}
          onChange={(event) => {
            setBody(event.target.value)
          }}
        />
        <p className="text-xs text-muted-foreground">{copy.commentVisibleToClient}</p>
        {error === '' ? null : (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" variant="outline" size="sm" className="w-fit" disabled={pending || body.trim() === ''}>
          {copy.commentPost}
        </Button>
      </form>
    </section>
  )
}

/** A Comments button that loads the thread only when opened, so a list of items stays light. */
export function ApprovalThreadToggle(props: Readonly<{ subject: 'deliverable' | 'content'; subjectId: string }>) {
  const copy = catalogFor(AGENCY_WORK_COPY, useLocale())
  const [open, setOpen] = useState(false)
  return open ? (
    <ApprovalThread {...props} />
  ) : (
    <Button
      variant="ghost"
      size="sm"
      className="w-fit"
      onClick={() => {
        setOpen(true)
      }}
    >
      {copy.commentsTitle}
    </Button>
  )
}

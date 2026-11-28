'use client'

import { Button } from '@ops/ui/components/ui/button'
import { Textarea } from '@ops/ui/components/ui/textarea'
import { useRouter } from 'next/navigation'
import { useRef, useState, useTransition } from 'react'
import { PORTAL_APPROVAL_COPY, type PortalApprovalCopy } from '../../../../i18n/client-approval-copy'
import { catalogFor, fill } from '../../../../i18n/locale'
import { useLocale } from '../../../../i18n/locale-context'
import type { ActionResult } from '../../../../server/action-result'
import { answerApproval } from '../../../../server/actions/work/portal-approval'

/** The text to show for a failed answer: a wait time for a rate limit, the note's own message, or the failure. */
function failureText(result: Extract<ActionResult, { ok: false }>, copy: PortalApprovalCopy): string {
  if (result.error.code === 'RATE_LIMITED')
    return fill(copy.rateLimited, { seconds: result.error.retryAfterSeconds ?? 60 })
  return result.error.fields?.note ?? result.error.message
}

/**
 * Sends an answer once at a time. The ref closes the gap before React re-renders, so two quick clicks send one
 * request; a changed or repeated answer reloads the page so the client sees the latest version.
 */
function useAnswer(copy: PortalApprovalCopy, onDone?: (message: string) => void) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [pending, startAnswer] = useTransition()
  const sending = useRef(false)
  const send = (input: Record<string, unknown>) => {
    if (sending.current) return
    sending.current = true
    startAnswer(async () => {
      const result = await answerApproval(input)
      sending.current = false
      setError(result.ok ? '' : failureText(result, copy))
      if (result.ok) onDone?.(copy.saved)
      if (result.ok || result.error.code === 'CONFLICT') router.refresh()
    })
  }
  return {
    error,
    pending,
    send,
    clear: () => {
      setError('')
    },
  }
}

interface AnswerProps {
  readonly token: string
  readonly kind: 'deliverable' | 'content'
  readonly itemId: string
  readonly version: number
}

interface ChangesFormProps {
  readonly id: string
  readonly copy: PortalApprovalCopy
  readonly pending: boolean
  readonly onSend: (note: string) => void
  readonly onCancel: () => void
}

function ChangesForm({ id, copy, pending, onSend, onCancel }: Readonly<ChangesFormProps>) {
  const [note, setNote] = useState('')
  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        onSend(note)
      }}
    >
      <label htmlFor={`note-${id}`} className="text-sm font-medium">
        {copy.changesLabel}
      </label>
      <Textarea
        id={`note-${id}`}
        value={note}
        required
        maxLength={5000}
        rows={4}
        autoFocus
        aria-describedby={`note-help-${id}`}
        onChange={(event) => {
          setNote(event.target.value)
        }}
      />
      <p id={`note-help-${id}`} className="text-xs text-muted-foreground">
        {copy.changesHelp}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? copy.saving : copy.sendChanges}
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
          {copy.cancel}
        </Button>
      </div>
    </form>
  )
}

/** Approve in one click, or open a note box to request changes. The answer carries the version the client read. */
export function ApprovalAnswer({ token, kind, itemId, version }: Readonly<AnswerProps>) {
  const copy = catalogFor(PORTAL_APPROVAL_COPY, useLocale())
  const [asking, setAsking] = useState(false)
  const { error, pending, send, clear } = useAnswer(copy)
  const target = kind === 'content' ? { contentItemId: itemId } : { deliverableId: itemId }
  const answer = (decision: 'approve' | 'request_changes', note = '') => {
    send({ token, kind, ...target, version, decision, note })
  }
  return (
    <div className="grid gap-3 print:hidden">
      {asking ? (
        <ChangesForm
          id={itemId}
          copy={copy}
          pending={pending}
          onSend={(note) => {
            answer('request_changes', note)
          }}
          onCancel={() => {
            setAsking(false)
            clear()
          }}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={pending}
            onClick={() => {
              answer('approve')
            }}
          >
            {pending ? copy.saving : copy.approve}
          </Button>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => {
              setAsking(true)
            }}
          >
            {copy.requestChanges}
          </Button>
        </div>
      )}
      {error === '' ? null : (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

/** Approves every waiting post in one click; each is still checked against the version the client read. */
export function ApproveAll({
  token,
  items,
}: Readonly<{ token: string; items: readonly { id: string; version: number }[] }>) {
  const copy = catalogFor(PORTAL_APPROVAL_COPY, useLocale())
  const [done, setDone] = useState('')
  const { error, pending, send } = useAnswer(copy, setDone)
  const approve = () => {
    send({
      token,
      kind: 'content_batch',
      items: items.map((item) => ({ contentItemId: item.id, version: item.version })),
    })
  }
  const message = error === '' ? done : error
  return (
    <div className="grid gap-2 print:hidden">
      <Button disabled={pending} onClick={approve}>
        {pending ? copy.saving : fill(copy.approveAll, { count: items.length })}
      </Button>
      {message === '' ? null : (
        <p className="text-sm text-muted-foreground" role="status">
          {message}
        </p>
      )}
    </div>
  )
}

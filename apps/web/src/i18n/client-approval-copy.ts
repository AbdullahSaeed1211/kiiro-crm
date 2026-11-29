import type { Locale } from './locale'

/** The approval section of the client portal. `{date}`, `{name}`, `{note}` and `{seconds}` are filled in. */
export interface PortalApprovalCopy {
  readonly waiting: string
  readonly earlier: string
  readonly project: string
  readonly sentOn: string
  readonly openLink: string
  /** `{name}` and `{size}` are filled in. */
  readonly download: string
  readonly about: string
  readonly commentsTitle: string
  readonly commentLabel: string
  readonly commentSend: string
  readonly commentNone: string
  readonly commentFromYou: string
  readonly commentSaved: string
  readonly approve: string
  readonly requestChanges: string
  readonly changesLabel: string
  readonly changesHelp: string
  readonly sendChanges: string
  readonly cancel: string
  readonly saving: string
  readonly approved: string
  readonly changesRequested: string
  readonly answeredOn: string
  readonly yourNote: string
  readonly saved: string
  readonly rateLimited: string
  /** `{channel}` is filled in. */
  readonly channel: string
  readonly planned: string
  readonly caption: string
  readonly approveAll: string
  readonly batchDone: string
}

/** What staff and the team read: the approval email and the notification. */
export interface ApprovalMessageCopy {
  /** `{title}` is filled in. */
  readonly subject: string
  /** `{name}`, `{agency}`, `{project}`, `{title}`, `{note}`, `{link}` and `{date}` are filled in. */
  readonly body: string
  /** The covering note's own paragraph, `{note}` filled in; left out when staff add none. */
  readonly noteParagraph: string
  readonly greetingFallback: string
  readonly linkPlaceholder: string
  /** `{title}` and `{project}` are filled in. */
  readonly approvedNotice: string
  readonly changesNotice: string
  /** `{title}` and `{project}` are filled in. */
  readonly commentNotice: string
  /** `{count}` and `{project}` are filled in. */
  readonly approvedBatchNotice: string
  /** Batch email: `{count}`, `{project}` and `{title}` (the list) are used. */
  readonly batchSubject: string
  readonly batchBody: string
  readonly batchLine: string
  readonly unscheduled: string
}

export const PORTAL_APPROVAL_COPY: Readonly<Record<Locale, PortalApprovalCopy>> = {
  en: {
    waiting: 'Waiting for your approval',
    earlier: 'Your earlier answers',
    project: 'Project: {name}',
    sentOn: 'Sent {date}',
    openLink: 'Open',
    download: 'Download {name} ({size})',
    about: 'About this work',
    commentsTitle: 'Comments',
    commentLabel: 'Add a comment',
    commentSend: 'Post comment',
    commentNone: 'No comments yet.',
    commentFromYou: 'You',
    commentSaved: 'Comment posted.',
    approve: 'Approve',
    requestChanges: 'Request changes',
    changesLabel: 'What should change?',
    changesHelp: 'Tell us what to fix. We will send an updated version.',
    sendChanges: 'Send request',
    cancel: 'Cancel',
    saving: 'Saving…',
    approved: 'Approved',
    changesRequested: 'Changes requested',
    answeredOn: 'Answered {date}',
    yourNote: 'Your note: {note}',
    saved: 'Thanks. Your answer was saved.',
    rateLimited: 'Too many answers in a short time. Try again in {seconds} seconds.',
    channel: 'Channel: {channel}',
    planned: 'Planned for {date}',
    caption: 'Post text',
    approveAll: 'Approve all {count}',
    batchDone: 'Thanks. {approved} approved, {refused} changed and need another look.',
  },
  es: {
    waiting: 'Esperando tu aprobación',
    earlier: 'Tus respuestas anteriores',
    project: 'Proyecto: {name}',
    sentOn: 'Enviado el {date}',
    openLink: 'Abrir',
    download: 'Descargar {name} ({size})',
    about: 'Sobre este trabajo',
    commentsTitle: 'Comentarios',
    commentLabel: 'Añadir un comentario',
    commentSend: 'Publicar comentario',
    commentNone: 'Aún no hay comentarios.',
    commentFromYou: 'Tú',
    commentSaved: 'Comentario publicado.',
    approve: 'Aprobar',
    requestChanges: 'Pedir cambios',
    changesLabel: '¿Qué debe cambiar?',
    changesHelp: 'Dinos qué corregir. Te enviaremos una versión actualizada.',
    sendChanges: 'Enviar solicitud',
    cancel: 'Cancelar',
    saving: 'Guardando…',
    approved: 'Aprobado',
    changesRequested: 'Cambios solicitados',
    answeredOn: 'Respondido el {date}',
    yourNote: 'Tu nota: {note}',
    saved: 'Gracias. Tu respuesta quedó guardada.',
    rateLimited: 'Demasiadas respuestas en poco tiempo. Inténtalo de nuevo en {seconds} segundos.',
    channel: 'Canal: {channel}',
    planned: 'Previsto para el {date}',
    caption: 'Texto de la publicación',
    approveAll: 'Aprobar las {count}',
    batchDone: 'Gracias. {approved} aprobadas, {refused} cambiaron y necesitan otra revisión.',
  },
}

export const APPROVAL_MESSAGE_COPY: Readonly<Record<Locale, ApprovalMessageCopy>> = {
  en: {
    subject: 'Please review: {title}',
    body: 'Hello {name},\n\n{agency} sent you something to review for {project}:\n\n{title}\n\n{note}Open it here to approve it or ask for changes:\n{link}\n\nThis link is private to you and works until {date}.',
    noteParagraph: '{note}\n\n',
    greetingFallback: 'there',
    linkPlaceholder: '[private approval link, created when you send]',
    approvedNotice: 'Client approved “{title}” in {project}.',
    changesNotice: 'Client asked for changes to “{title}” in {project}.',
    commentNotice: 'Client commented on “{title}” in {project}.',
    approvedBatchNotice: 'Client approved {count} posts in {project}.',
    batchSubject: 'Please review {count} posts for {project}',
    batchBody:
      'Hello {name},\n\n{agency} sent you {count} posts to review for {project}:\n\n{title}\n\n{note}Open them here to approve them or ask for changes:\n{link}\n\nThis link is private to you and works until {date}.',
    batchLine: '- {title} ({detail})',
    unscheduled: 'no date yet',
  },
  es: {
    subject: 'Por favor revisa: {title}',
    body: 'Hola {name}:\n\n{agency} te envió algo para revisar en {project}:\n\n{title}\n\n{note}Ábrelo aquí para aprobarlo o pedir cambios:\n{link}\n\nEste enlace es privado y funciona hasta el {date}.',
    noteParagraph: '{note}\n\n',
    greetingFallback: 'equipo',
    linkPlaceholder: '[enlace privado de aprobación, se crea al enviar]',
    approvedNotice: 'El cliente aprobó “{title}” en {project}.',
    changesNotice: 'El cliente pidió cambios en “{title}” en {project}.',
    commentNotice: 'El cliente comentó “{title}” en {project}.',
    approvedBatchNotice: 'El cliente aprobó {count} publicaciones en {project}.',
    batchSubject: 'Por favor revisa {count} publicaciones de {project}',
    batchBody:
      'Hola {name}:\n\n{agency} te envió {count} publicaciones para revisar en {project}:\n\n{title}\n\n{note}Ábrelas aquí para aprobarlas o pedir cambios:\n{link}\n\nEste enlace es privado y funciona hasta el {date}.',
    batchLine: '- {title} ({detail})',
    unscheduled: 'sin fecha aún',
  },
}

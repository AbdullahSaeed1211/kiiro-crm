import type { Locale } from './locale'

export interface OAuthCopy {
  readonly title: string
  /** `{app}` is the connecting app's name. */
  readonly intro: string
  readonly accessLabel: string
  readonly fullAccess: string
  readonly readOnly: string
  readonly signedInAs: string
  readonly connectAs: string
  readonly connectAsMe: string
  readonly connectAsHint: string
  readonly approve: string
  readonly deny: string
  readonly footnote: string
  readonly errorTitle: string
  readonly continueIntro: string
  readonly continue: string
  readonly errors: Readonly<Record<'incomplete' | 'unknown_client' | 'unregistered_redirect' | 'not_allowed', string>>
}

export const OAUTH_COPY: Readonly<Record<Locale, OAuthCopy>> = {
  en: {
    title: 'Connect an app',
    intro: '{app} wants to use this workspace.',
    accessLabel: 'It will be able to',
    fullAccess: 'See and change the records you can see and change.',
    readOnly: 'See the records you can see. It cannot change anything.',
    signedInAs: 'Signed in as',
    connectAs: 'Connect as',
    connectAsMe: 'Me',
    connectAsHint: 'The app acts as the member you choose.',
    approve: 'Allow',
    deny: 'Deny',
    footnote: 'You can disconnect the app at any time. Only allow apps you trust.',
    errorTitle: 'This app cannot connect',
    continueIntro: 'Continue to review what {app} can do in this workspace.',
    continue: 'Continue',
    errors: {
      incomplete: 'The link from the app is incomplete. Start again from the app.',
      unknown_client: 'This app is not registered with this workspace. Start again from the app.',
      unregistered_redirect: 'The app sent a return address it did not register. Start again from the app.',
      not_allowed: 'You cannot connect the app as that member.',
    },
  },
  es: {
    title: 'Conectar una aplicación',
    intro: '{app} quiere usar este espacio de trabajo.',
    accessLabel: 'Podrá',
    fullAccess: 'Ver y cambiar los registros que tú puedes ver y cambiar.',
    readOnly: 'Ver los registros que tú puedes ver. No puede cambiar nada.',
    signedInAs: 'Sesión iniciada como',
    connectAs: 'Conectar como',
    connectAsMe: 'Yo',
    connectAsHint: 'La aplicación actúa como el miembro que elijas.',
    approve: 'Permitir',
    deny: 'Rechazar',
    footnote: 'Puedes desconectar la aplicación cuando quieras. Permite solo aplicaciones de confianza.',
    errorTitle: 'Esta aplicación no puede conectarse',
    continueIntro: 'Continúa para revisar lo que {app} puede hacer en este espacio de trabajo.',
    continue: 'Continuar',
    errors: {
      incomplete: 'El enlace de la aplicación está incompleto. Empieza de nuevo desde la aplicación.',
      unknown_client:
        'Esta aplicación no está registrada en este espacio de trabajo. Empieza de nuevo desde la aplicación.',
      unregistered_redirect:
        'La aplicación envió una dirección de retorno que no registró. Empieza de nuevo desde la aplicación.',
      not_allowed: 'No puedes conectar la aplicación como ese miembro.',
    },
  },
}

/** Connected apps: OAuth grants that act as, or were approved by, the signed-in person. */
export const OAUTH_CONTRACTS = {
  'oauth.grants.list': {
    method: 'GET',
    path: '/api/v1/oauth/grants',
    summary: 'Apps connected through OAuth that act as you or that you approved; no tokens.',
    success: 200,
  },
  'oauth.grants.revoke': {
    method: 'DELETE',
    path: '/api/v1/oauth/grants/:id',
    summary: 'Disconnect an app; every token issued to it stops working at once.',
    success: 200,
  },
} as const

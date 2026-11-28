import { decide } from './decision'

export const POST = (request: Request, context: Parameters<typeof decide>[1]): Promise<Response> =>
  decide(request, context, 'approve')

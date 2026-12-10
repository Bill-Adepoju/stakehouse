import type { FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';

/** An error that maps straight to an HTTP response: { error: { code, message } }. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Validates input against a zod schema; on failure answers 422 with every issue. */
export function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'The request is not valid', result.error.issues);
  }
  return result.data;
}

/** Reads the Idempotency-Key header that money-moving requests must send. */
export function idempotencyKey(request: FastifyRequest): string {
  const key = request.headers['idempotency-key'];
  if (typeof key !== 'string' || key.length === 0 || key.length > 100) {
    throw new ApiError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Send an Idempotency-Key header');
  }
  return key;
}

export function sendError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof ApiError) {
    return reply.status(error.status).send({
      error: { code: error.code, message: error.message, details: error.details },
    });
  }
  const status = (error as { statusCode?: number }).statusCode;
  if (status && status >= 400 && status < 500) {
    return reply.status(status).send({
      error: { code: 'BAD_REQUEST', message: (error as Error).message },
    });
  }
  reply.log.error(error);
  return reply.status(500).send({ error: { code: 'INTERNAL', message: 'Something went wrong' } });
}

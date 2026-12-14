export class CloudError extends Error {
  modelDispatched?: boolean
  diagnosticCode?: string
  constructor(public code: string, message: string, public status = 0, public automaticRetryAllowed?: boolean) { super(message) }
}

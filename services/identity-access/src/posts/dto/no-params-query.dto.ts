/**
 * M2-5-PST-02: both post endpoints deliberately take no request parameters.
 *
 * The pre-flight decides what to return from the session alone, so an
 * accountId, balance or accountType in the query string is not merely ignored -
 * naming one is refused. That is the visible half of "never trust a
 * client-supplied balance or account ID": the caller cannot even attempt to
 * point the call at another account, because there is no parameter to point it
 * with.
 *
 * An empty class is what makes that work. The global ValidationPipe runs with
 * whitelist and forbidNonWhitelisted (main.ts), but it only validates a
 * parameter that a handler actually declares; a handler with no @Query() would
 * quietly accept anything. Declaring a DTO with no properties tells the pipe
 * "this route accepts query, and accepts none of it".
 */
export class NoParamsQueryDto {}

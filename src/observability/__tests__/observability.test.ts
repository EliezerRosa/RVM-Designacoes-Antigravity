import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  maskPhone,
  redactSecretsAndPii,
  scrubSentryBreadcrumb,
  scrubSentryEvent,
} from '../piiScrubber';
import { buildSentryEnvelope, parseSentryDsn } from '../../../api/_sentryEdge';

describe('Observabilidade Sentry/APM — Scrubber LGPD e Envelope Edge', () => {
  it('mascara telefones mantendo apenas prefixo e 2 dígitos finais', () => {
    assert.equal(maskPhone('5527999991234'), '5527****34');
    assert.equal(maskPhone('+55 (27) 98888-4321'), '5527****21');
    assert.equal(maskPhone('123'), '***');
  });

  it('remove segredos de URL, tokens Bearer/prefixados, e-mails e telefones brasileiros', () => {
    const raw =
      'Falha em https://app.example/?portal=status-pdf-print&token=rvm_prt_abc1234567890&apikey=secret_9999 ' +
      'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig contato usuario.teste@exemplo.org tel (27) 99876-5432 e 5527998765432';
    const clean = redactSecretsAndPii(raw);

    assert.equal(clean.includes('rvm_prt_abc1234567890'), false);
    assert.equal(clean.includes('secret_9999'), false);
    assert.equal(clean.includes('eyJhbGciOiJIUzI1NiJ9'), false);
    assert.equal(clean.includes('usuario.teste@exemplo.org'), false);
    assert.equal(clean.includes('99876-5432'), false);
    assert.equal(clean.includes('5527998765432'), false);
    assert.ok(clean.includes('token=[REDACTED]'));
    assert.ok(clean.includes('[REDACTED_EMAIL]'));
    assert.ok(clean.includes('[REDACTED_PHONE]'));
  });

  it('higieniza eventos e breadcrumbs Sentry sem perder tags nem tipo da exceção', () => {
    const scrubbed = scrubSentryEvent({
      message: 'Erro ao enviar para 5527991112233',
      tags: { 'rvm.surface': 'ui2-conversa' },
      user: { id: 'pub-42', email: 'sigilo@exemplo.org', ip_address: '127.0.0.1' },
      request: {
        url: 'https://app.example/?token=rvm_bot_1234567890abcd',
        query_string: 'weekId=2026-12-07&token=rvm_bot_1234567890abcd',
        headers: { authorization: 'Bearer abcdef1234567890', 'user-agent': 'Chrome' },
        cookies: { sid: 'cookie-val' },
      },
      exception: {
        values: [{ type: 'Error', value: 'Timeout com rvm_prt_1234567890abcd para (27) 99123-4567' }],
      },
      extra: {
        phone: '5527991234567',
        token: 'segredo-total',
        weekId: '2026-12-07',
      },
      breadcrumbs: [
        scrubSentryBreadcrumb({
          category: 'fetch',
          message: 'GET https://app.example/?token=xyz12345678',
          data: { recipient_phone: '5527991234567', status: 500 },
        }),
      ],
    });

    assert.equal((scrubbed.tags as Record<string, string>)['rvm.surface'], 'ui2-conversa');
    assert.deepEqual(scrubbed.user, { id: 'pub-42' });
    assert.equal((scrubbed.request as Record<string, unknown>).cookies, undefined);
    assert.equal(
      ((scrubbed.request as Record<string, unknown>).headers as Record<string, string>).authorization,
      '[REDACTED]'
    );
    assert.equal(
      ((scrubbed.request as Record<string, unknown>).url as string).includes('rvm_bot_'),
      false
    );
    assert.equal((scrubbed.extra as Record<string, string>).phone, '5527****67');
    assert.equal((scrubbed.extra as Record<string, string>).token, '[REDACTED]');
    assert.equal((scrubbed.extra as Record<string, string>).weekId, '2026-12-07');
    assert.equal(
      JSON.stringify(scrubbed).includes('sigilo@exemplo.org'),
      false
    );
    assert.equal(
      JSON.stringify(scrubbed).includes('99123-4567'),
      false
    );
  });

  it('parseia DSN Sentry e monta Envelope Edge higienizado', () => {
    const parsed = parseSentryDsn('https://abc123key@o999.ingest.de.sentry.io/424242');
    assert.ok(parsed);
    assert.equal(parsed.publicKey, 'abc123key');
    assert.equal(parsed.projectId, '424242');
    assert.equal(parsed.envelopeUrl, 'https://o999.ingest.de.sentry.io/api/424242/envelope/');
    assert.equal(parseSentryDsn(''), null);
    assert.equal(parseSentryDsn('not-a-url'), null);

    const envelope = buildSentryEnvelope(
      'https://abc123key@o999.ingest.de.sentry.io/424242',
      '/api/chat',
      new Error('Falha ao consultar token=rvm_prt_secret12345678 de teste@exemplo.org'),
      { provider: 'gemini', phone: '5527998887766' }
    );
    const lines = envelope.split('\n');
    assert.equal(lines.length, 3);
    const body = JSON.parse(lines[2]);
    assert.equal(body.tags['rvm.route'], '/api/chat');
    assert.equal(body.exception.values[0].value.includes('rvm_prt_secret12345678'), false);
    assert.equal(body.exception.values[0].value.includes('teste@exemplo.org'), false);
    assert.equal(body.extra.phone, '5527****66');
    assert.equal(body.extra.provider, 'gemini');
  });
});

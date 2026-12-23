import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost, MAX_MESSAGE_LENGTH } from '../web-app/functions/api/feedback.js';

const valid = { type: 'error', message: 'The phone number is wrong.' };

/** Post to the endpoint with a stand-in for the email Worker. */
async function post(body, { headers = {}, url = 'https://vivaslo.org/api/feedback', sender } = {}) {
  const sent = [];
  const env = {
    EMAIL_SENDER: {
      fetch: sender ?? (async (_url, init) => {
        sent.push(JSON.parse(init.body));
        return Response.json({ success: true });
      })
    }
  };
  const request = new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://vivaslo.org', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body)
  });
  const response = await onRequestPost({ request, env });
  return { response, sent, json: await response.json() };
}

test('sends feedback from the site, without CORS headers', async () => {
  const { response, sent } = await post({ ...valid, email: 'a@example.com' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].replyTo, 'a@example.com');
  assert.match(sent[0].content, /The phone number is wrong\./);
});

test('accepts previews, local development, and requests with no Origin', async () => {
  const preview = 'https://my-branch.homeless-in-slo-resource-guide.pages.dev';
  assert.equal((await post(valid, { headers: { Origin: preview } })).response.status, 200);
  const local = 'http://localhost:8788';
  assert.equal((await post(valid, { url: `${local}/api/feedback`, headers: { Origin: local } })).response.status, 200);

  const request = new Request('https://vivaslo.org/api/feedback', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(valid)
  });
  const env = { EMAIL_SENDER: { fetch: async () => Response.json({}) } };
  assert.equal((await onRequestPost({ request, env })).status, 200);
});

test('refuses other websites, including lookalike hosts', async () => {
  for (const Origin of ['https://evil.example', 'https://notvivaslo.org', 'https://vivaslo.org.evil.example', 'null']) {
    const { response, sent } = await post(valid, { headers: { Origin } });
    assert.equal(response.status, 403, Origin);
    assert.equal(sent.length, 0);
  }
});

test('refuses content that is not JSON', async () => {
  assert.equal((await post(valid, { headers: { 'Content-Type': 'text/plain' } })).response.status, 415);
  assert.equal((await post('{nope')).response.status, 400);
  for (const body of ['null', '[]', '"text"', '{}']) {
    assert.equal((await post(body)).response.status, 400, body);
  }
});

test('limits the message and the whole body', async () => {
  // Three bytes per character: the longest message must also fit the body limit
  const longest = '€'.repeat(MAX_MESSAGE_LENGTH);
  assert.equal((await post({ ...valid, message: longest })).response.status, 200);
  assert.equal((await post({ ...valid, message: `${longest}x` })).response.status, 413);
  assert.equal((await post({ ...valid, junk: 'x'.repeat(70000) })).response.status, 413);
});

test('keeps message line breaks but not those in other fields', async () => {
  const { sent } = await post({
    type: 'error\nBcc: x@example.com', message: 'one\r\ntwo', name: `A\nEmail: forged ${'n'.repeat(500)}`
  });
  assert.doesNotMatch(sent[0].subject, /\n/);
  assert.match(sent[0].content, /one\ntwo/);
  assert.doesNotMatch(sent[0].content, /^Email: forged/m);
  assert.doesNotMatch(sent[0].content, /n{201}/);
});

test('does not reveal internal errors', async () => {
  const { response, json } = await post(valid, { sender: async () => { throw new Error('secret detail'); } });
  assert.equal(response.status, 500);
  assert.doesNotMatch(JSON.stringify(json), /secret detail/);
});

/**
 * Cloudflare Pages Function for handling feedback submissions
 * This endpoint receives feedback from the web app and sends it via email
 * using Cloudflare Email Routing through a service-bound Worker
 */

// Size limits. The two feedback forms set matching maxlength attributes, so a
// person using the site never reaches the server-side checks.
export const MAX_MESSAGE_LENGTH = 10000;
const MAX_BODY_BYTES = 64 * 1024;

// The site's own addresses, in addition to whichever host served the request
const SITE_HOSTS = ['vivaslo.org', 'homeless-in-slo-resource-guide.pages.dev'];

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    if (!isAllowedOrigin(request)) {
      return jsonResponse(403, { error: 'Feedback must be sent from the VivaSLO site' });
    }

    // Requiring JSON makes browsers ask permission (a CORS preflight) before
    // sending from another site. No permission is given, so they stop there.
    const contentType = request.headers.get('Content-Type') || '';
    if (!/^application\/json\s*(;|$)/i.test(contentType)) {
      return jsonResponse(415, { error: 'Expected JSON' });
    }

    const body = await readLimitedText(request, MAX_BODY_BYTES);
    if (body === null) {
      return jsonResponse(413, { error: 'Feedback is too long' });
    }

    let input;
    try {
      input = JSON.parse(body);
    } catch {
      return jsonResponse(400, { error: 'Invalid JSON' });
    }

    const data = cleanFeedback(input);

    // Validate required fields
    if (!data.message || !data.type) {
      return jsonResponse(400, {
        error: 'Missing required fields',
        details: 'Message and type are required'
      });
    }

    if (data.message.length > MAX_MESSAGE_LENGTH) {
      return jsonResponse(413, { error: 'Feedback is too long' });
    }

    // Format the email content
    const emailContent = formatFeedbackEmail(data);

    // Send email via Email Routing through service-bound Worker
    // Note: The EMAIL_SENDER binding must be configured in the Cloudflare dashboard
    // under Pages project Settings > Functions > Service bindings
    const emailResponse = await sendEmail(env, {
      to: 'showerthepeopleslo@gmail.com',
      subject: `Feedback (${data.type}) - VivaSLO`,
      content: emailContent,
      replyTo: data.email && isValidEmail(data.email) ? data.email : null
    });

    if (!emailResponse.ok) {
      const errorData = await emailResponse.json();
      throw new Error(errorData.error || 'Failed to send email');
    }

    return jsonResponse(200, {
      success: true,
      message: 'Feedback submitted successfully'
    });

  } catch (error) {
    // Log the cause, but do not describe our internals to the caller
    console.error('Error processing feedback:', error);
    return jsonResponse(500, { error: 'Failed to submit feedback' });
  }
}

/**
 * Build a JSON response. It deliberately has no Access-Control-Allow-Origin
 * header: only our own pages use this endpoint.
 */
function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

/**
 * Check that a browser sent this request from one of our own pages.
 *
 * Browsers set Origin on every POST and page scripts cannot change it. A
 * request without one did not come from a page on another site, so it is let
 * through. This does not stop scripts run outside a browser, which can send any
 * Origin; the rate limiting rule in the Cloudflare dashboard is for those.
 */
function isAllowedOrigin(request) {
  const origin = request.headers.get('Origin');
  if (origin === null) return true;

  let host;
  try {
    host = new URL(origin).host;
  } catch {
    return false; // includes the literal "null" that sandboxed frames send
  }

  return host === new URL(request.url).host ||
    SITE_HOSTS.some(site => host === site || host.endsWith(`.${site}`));
}

/**
 * Read the request body as text, or return null if it exceeds maxBytes.
 * Counts the bytes that arrive rather than trusting Content-Length.
 */
async function readLimitedText(request, maxBytes) {
  if (!request.body) return '';

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      reader.cancel().catch(() => {});
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

/**
 * Keep only the fields we use, as strings of bounded length. Everything but
 * the message becomes a single line, so it cannot forge other lines of the
 * email. The message is not shortened here: cutting it silently would lose what
 * someone wrote, so the caller rejects it instead.
 */
function cleanFeedback(input) {
  const source = input && typeof input === 'object' ? input : {};
  const line = (value, maxLength) => typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, maxLength)
    : '';

  return {
    name: line(source.name, 200),
    email: line(source.email, 254),
    type: line(source.type, 50),
    timestamp: line(source.timestamp, 100),
    section: line(source.section, 500),
    directoryEntry: line(source.directoryEntry, 500),
    url: line(source.url, 2000),
    message: typeof source.message === 'string'
      ? source.message.replace(/\r\n/g, '\n').trim()
      : ''
  };
}

/**
 * Format feedback data into email content
 */
function formatFeedbackEmail(data) {
  let content = `
FEEDBACK SUBMISSION
===================

From: ${data.name || 'Anonymous'}
Email: ${data.email || 'Not provided'}
Type: ${data.type}
Timestamp: ${data.timestamp || new Date().toISOString()}

Current Section: ${data.section || 'Not specified'}`;

  if (data.directoryEntry) {
    content += `\nDirectory Entry: ${data.directoryEntry}`;
  }

  content += `\nPage URL: ${data.url || 'Not provided'}

MESSAGE:
--------
${data.message}

---
This feedback was submitted via the VivaSLO web app.
`;

  return content;
}

/**
 * Send email via Email Routing through service-bound Worker
 * The EMAIL_SENDER service binding must be configured in Cloudflare dashboard
 */
async function sendEmail(env, { to, subject, content, replyTo }) {
  // Check if the EMAIL_SENDER binding is available
  if (!env.EMAIL_SENDER) {
    throw new Error('EMAIL_SENDER service binding not configured. Please add it in the Cloudflare dashboard.');
  }

  const emailPayload = {
    to: to,
    subject: subject,
    content: content,
    from: {
      email: 'noreply@vivaslo.org',
      name: 'VivaSLO'
    },
    ...(replyTo && { replyTo: replyTo })
  };

  // Call the service-bound Worker
  return await env.EMAIL_SENDER.fetch('https://email-sender/', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(emailPayload)
  });
}

/**
 * Simple email validation
 */
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

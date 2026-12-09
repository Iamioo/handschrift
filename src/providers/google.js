// Anmeldung mit Google (Google Identity Services).
// Das Frontend schickt das ID-Token, das Google nach dem Klick auf den Button liefert.

import { createRemoteJWKSet, jwtVerify } from 'jose';

// Googles öffentliche Schlüssel. jose lädt sie bei Bedarf und hält sie im Speicher.
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

export const google = {
  id: 'google',

  // Prüft das ID-Token und gibt { sub, email } zurück. Wirft bei ungültigem Token.
  async verify(body, env) {
    if (!env.GOOGLE_CLIENT_ID) throw new Error('GOOGLE_CLIENT_ID ist nicht gesetzt');
    const credential = body && body.credential;
    if (typeof credential !== 'string' || !credential) throw new Error('credential fehlt');

    const { payload } = await jwtVerify(credential, JWKS, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: env.GOOGLE_CLIENT_ID,
    });

    if (payload.email_verified !== true) throw new Error('E-Mail nicht bestätigt');
    if (typeof payload.sub !== 'string' || !payload.sub) throw new Error('sub fehlt');

    return { sub: payload.sub, email: typeof payload.email === 'string' ? payload.email : null };
  },
};

// Alle Login-Anbieter. Ein neuer Anbieter (Microsoft, Apple) braucht nur eine Datei
// mit { id, verify(body, env) } und einen Eintrag hier. verify gibt { sub, email } zurück.

import { google } from './google.js';

export const providers = {
  [google.id]: google,
};

import { form } from './state.svelte';
import { accessToken, serviceToken } from './google';
/** An access token for whichever connection method is chosen. */
export const connect = () => form.auth === 'service'
  ? serviceToken(form.serviceJson, form.access)
  : accessToken(form.clientId.trim(), form.clientSecret.trim(), form.refreshToken.trim());

// Hands the Google authorization result back to the generator tab, then closes.
// BroadcastChannel works even when Google's pages sever window.opener.
(function () {
  var params = new URLSearchParams(location.search);
  var result = { code: params.get('code'), state: params.get('state'), error: params.get('error') };
  // Remove the one-time code from the address bar and history.
  history.replaceState(null, '', location.pathname);
  try { var channel = new BroadcastChannel('amaterasu-generator-oauth'); channel.postMessage(result); channel.close(); } catch (e) {}
  try { localStorage.setItem('amaterasu-generator-oauth', JSON.stringify(result)); localStorage.removeItem('amaterasu-generator-oauth'); } catch (e) {}
  document.getElementById('status').textContent = result.error
    ? 'Google sign-in was cancelled. You can close this window.'
    : 'Signed in. You can close this window and return to the generator.';
  setTimeout(function () { window.close(); }, 600);
})();

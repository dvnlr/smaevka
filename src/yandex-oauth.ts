// Yandex uses the first registered callback when redirect_uri is omitted.
// The API/debug client displays the code on Yandex's verification page.
export function authorizationUrl(
  clientId: string,
  challenge: string,
  state: string,
) {
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    scope: "cloud_api:disk.app_folder",
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
  });
  return "https://oauth.yandex.ru/authorize?" + query.toString();
}
export function tokenBody(clientId: string, code: string, verifier: string) {
  return new URLSearchParams({
    grant_type: "authorization_code",
    client_id: clientId,
    code,
    code_verifier: verifier,
  }).toString();
}

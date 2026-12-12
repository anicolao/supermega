import assert from "node:assert/strict";

// Start the emulator's rule engine before timing the first UI interaction.
// Exercise both services with an isolated identity and never create a game.
export async function checkEmulators() {
  const auth = "127.0.0.1:9697";
  const store = "127.0.0.1:8697";
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, auth);
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, store);
  const signup = await fetch(
    `http://${auth}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-supermega-key`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ returnSecureToken: true }),
    },
  );
  assert.equal(signup.status, 200, "Auth emulator did not accept a demo user");
  const { idToken } = await signup.json();
  const url = `http://${store}/v1/projects/demo-supermega/databases/(default)/documents/previews/tablet-review/rooms/PREFLIGHT`;
  assert.equal((await fetch(url)).status, 403, "The room must be private");
  const read = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  assert.equal(
    read.status,
    404,
    "Expected an authorized read of an empty room",
  );
}

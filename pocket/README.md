# Pi Pocket

Pi Pocket connects your phone browser to the packaged Pi desktop app. You can search and switch sessions, queue a message or guide a running task, answer Pi extension questions and approvals, and preview files in the active workspace. The Mac or Linux desktop must remain running and reachable.

## Set up on the desktop

With Node.js available, run this from the repository root:

```sh
node pocket/setup.cjs
node pocket/gateway.cjs
```

Save the generated password in your password manager. Setup stores a salted verifier and creates the desktop bridge's enable file. It refuses to replace an existing password. A packaged Pi app reads these files at startup. Open or restart Pi after setup and visit `http://127.0.0.1:18842` on the same computer to test. The local HTTP listener binds to loopback.

The default state directory is `~/AI/state/pi-pocket`. To use a different private directory, pass the same `PI_POCKET_DIR` to setup, the gateway, and the packaged Pi process. The bridge uses a Unix-domain socket and currently targets macOS and Linux.

## Connect a phone

Run the gateway with your chosen HTTPS origin:

```sh
PI_POCKET_ORIGIN=https://pi.example.com node pocket/gateway.cjs
```

Point your own HTTPS reverse proxy or tunnel to the loopback origin `http://127.0.0.1:18842`. Preserve the original `Host` and `Origin` request headers. The hostname must match `PI_POCKET_ORIGIN`. You can change the internal listener using `PI_POCKET_PORT` and matching the upstream port in your proxy. Open the HTTPS URL on your phone and enter the password. Use your browser's Add to Home Screen action if desired.

The gateway uses an HttpOnly, Secure, same-site cookie for HTTPS sessions. The desktop RPC and socket stay local. Share access only with people permitted to operate your Pi session and see files from its workspaces. The phone client keeps unsent drafts in page memory and makes authenticated requests with `Cache-Control: no-store`. Restarting the gateway revokes its active login sessions.

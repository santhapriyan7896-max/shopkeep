# "Continue with Google"

Free. Until both keys are set, the button doesn't show and email + password works as before.

1. Open https://console.cloud.google.com and pick (or create) a project, e.g. "Shopkeep".
2. **Google Auth Platform → Get started**: app name `Shopkeep`, your support email, audience **External**, contact email.
3. **Branding**: home page = your site's address, privacy policy = `<your site>/privacy.html`.
   Leave the logo empty: adding one starts a brand review by Google.
4. **Clients → Create client → Web application**. Under **Authorized redirect URIs** add, exactly:
   - `https://shopkeep-j2d1.onrender.com/auth/google/callback`
   - `https://<your ADMIN_URL host>/auth/google/callback`, if the admin panel has its own address
   - `http://localhost:3033/auth/google/callback`, only to test on your own computer
5. Copy the **Client ID** and **Client secret** into Render → Environment as `GOOGLE_CLIENT_ID` and
   `GOOGLE_CLIENT_SECRET`. Save; Render restarts by itself.
6. **Audience → Publish app**. Only name and email are asked for, so no data-access review is needed.

`redirect_uri_mismatch` from Google means the address in step 4 differs from the site's
(`PUBLIC_URL`, or Render's own address): https, no slash at the end.

An email that already has a password account is asked for that password once, then the two are
connected. Accounts made with Google can set a password under Settings → Account.

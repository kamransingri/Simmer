# Setting up accounts

Accounts are optional. Without the two settings in step 3, Simmer works exactly as before and shows no sign-in. With them, people can sign in and have the same recipes on every device.

[Supabase](https://supabase.com) keeps the accounts and the data. Simmer stays plain static files, so it can be hosted anywhere.

## 1. Make the project

1. Create a free Supabase account and a new project. Choose the region nearest you. Keep the database password somewhere safe; Simmer never needs it.
2. In the project, open **SQL Editor**, paste all of [`supabase/setup.sql`](../supabase/setup.sql) and press **Run**. It makes the table, the private photo storage and the rules that let each person reach only their own data.

## 2. Settings for signing in

Under **Authentication**:

1. **URL Configuration:** set the Site URL to the published address of Simmer. Under Redirect URLs add that address and `http://localhost:5173/`. Each new address, such as a new host, must be added here.
2. **Sign In / Providers, Email:** keep "Confirm email" on, and set the minimum password length to 8.
3. **SMTP** (needed for email sign-up and password resets): Supabase's built-in email only reaches members of your own Supabase team, 2 an hour, and its emails can't be changed. Turn on custom SMTP with an email-sending service, or with a Gmail address and an [app password](https://support.google.com/accounts/answer/185833) (host `smtp.gmail.com`, port `587`). Type that password into Supabase yourself; it never goes in this project.
4. **Email templates:** Simmer asks for a code, so it also works when the email is opened on another device. In **Confirm signup** and **Reset password**, replace the link with:

   ```html
   <p>Your Simmer code is <b>{{ .Token }}</b></p>
   ```

5. **Google** (optional, for "Continue with Google"): in the [Google Cloud console](https://console.cloud.google.com/apis/credentials), create an OAuth client of type "Web application". Its redirect address is the one Supabase shows on the Google provider's page. Copy the client ID and secret into that page right away: Google shows the secret only once, and a lost one is replaced with "Add secret". While the Google app's audience is "Testing", only the test users listed there can sign in; publish it to let anyone in. People signing in can see its support email.

## 3. Connect Simmer

In Supabase, **Settings, API Keys** has the project's address and its *publishable* key. Put them in a file named `.env.local` in this folder (git ignores it):

```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Restart `npm run dev`, and publish again for the live site. The publishable key is meant to be public. Never put the *secret* key (`sb_secret_...`) in this project: it opens everyone's data.

## Good to know

- **Free plan:** Supabase pauses a free project after a week without use. Simmer keeps working on each device and says the account can't be reached; press Restore in the Supabase dashboard and it syncs again. Free projects have no backups, so the backup file in Simmer's Settings is still worth making.
- **How syncing works:** everything stays on the device too. `src/sync.ts` compares the device, the account, and what they last agreed on (`src/services/agreed.ts`), and `src/domain/merge.ts` joins them: changes to different things are all kept, and the newer one wins when both changed the same thing. It runs 2 seconds after a change, when Simmer is opened or looked at again, and when the internet comes back.
- **Moving to another service:** only `src/services/cloud.ts` talks to Supabase.

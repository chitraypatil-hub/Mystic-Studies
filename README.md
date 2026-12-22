# Mystic Studies and AETHRA Creator Studio

This repository contains the Firebase Hosting app in `public/`, the AETHRA Game and Anime Studio, and the supporting Firebase and Supabase source.

## Open the app from a browser

Create a GitHub Codespace from the `main` branch. The included dev container checks the JavaScript files when it is created. In its terminal, run:

```sh
npm run start
```

Open the forwarded port 4173 to use the local app. Edit the app in `public/`; Firebase Hosting publishes that folder. The desktop Game Studio and Anime Studio entries are administrator-only.

## Check the Studio code

```sh
npm run check
npm test
```

## Configure live deployment

The GitHub workflow checks pull requests and deploys the `main` branch to Firebase Hosting. Before it can deploy, add the repository Actions secret named `FIREBASE_SERVICE_ACCOUNT_MYSTIC_STUDIES_6F946`. Create and add the service account through Firebase Hosting's GitHub integration (`firebase init hosting:github`) while signed into the Firebase project. Keep the service account JSON only in the GitHub secret; never commit it.

After the secret is configured, merge approved changes into `main` to publish them. Pull request checks do not publish the app. The workflow deploys Hosting only; Firebase Functions and Supabase Edge Functions need their own deployment workflow.

The browser app uses the configured Firebase and Supabase project. Keep test edits mindful of its connected backend.

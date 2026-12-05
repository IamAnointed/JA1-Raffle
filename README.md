# Raffle Draw (Netlify)

## Deploy
1. Push this folder to GitHub, then in Netlify: Add new site > Import an existing project.
   (Or: `npm i -g netlify-cli && npm i && netlify deploy --prod`)
2. Site configuration > Environment variables > add `ADMIN_PIN` = your secret PIN. Redeploy.
3. Open your site, enter the same PIN in Settings. The QR points to `<your-site>/#join`.

Note: plain drag-and-drop deploys do NOT run the function, so use Git or the CLI.

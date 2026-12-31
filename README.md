# nammahari.com

One Cloudflare Worker serves the site and the admin. Posts and the home page live in D1, photos in R2.

## Run it here

    npm install
    echo LOCAL_ADMIN=yes > .dev.vars
    npm run setup
    npm run dev

Open http://localhost:5190 and http://localhost:5190/admin. `LOCAL_ADMIN` only works on localhost.

    npm run check
    npm test

`check` is the type check. It also runs before every deploy.

## Where things are

- `src/` is the Worker, `web/` is what runs in the browser, and `shared/` is used by both. It is all TypeScript.
- `npm run build` turns `web/` into `public/site.js` and `public/admin/admin.js`. Dev and deploy run it for you.

## Put it live

    npx wrangler d1 migrations apply DB --remote
    npm run deploy

`/admin` sits behind a Cloudflare Access application. `ACCESS_TEAM` and `ACCESS_AUD` in `wrangler.jsonc` name it. If either is empty, `/admin` is shut.

To run your own copy, change those two, the `database_id` and the domains in the `deploy` script of `package.json`, and create an R2 bucket called `nammahari-photos`.

The typeface is [Geist](https://github.com/vercel/geist-font) by Vercel, under the SIL Open Font License 1.1.

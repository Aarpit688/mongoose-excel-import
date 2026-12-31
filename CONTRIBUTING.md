# Contributing

Thanks for helping. Small, focused changes are easiest to review.

## Set up
You need Node 22 or later.

```
npm ci
npm test
```

The tests need no database. To try the example app, start MongoDB (use a test database only), run `npm start` and open http://127.0.0.1:3000.

## Before you start
- Pick an open issue and comment that you want it, so two people don't do the same work.
- For a new feature or a big change, open an issue first and wait for a reply.

## Pull requests
- One change per pull request.
- Add a test that fails without your change.
- Update the README if behaviour changes.
- Understand every line you send. If an AI tool wrote a big part, say which one.

## Reporting a bug
Include your Node and Mongoose versions, your schema, the error, and a small sample sheet. Never attach real or private data.

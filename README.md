# COYN

COYN is a browser-based practice arcade. Pick Long or Short in Flip, select blocks in Mine, or create a custom token to try both games with your own artwork. Prices, balances, mining rewards, and token launches are simulated. The demo uses no wallet or on-chain transactions.

## Run locally

From the repository root, serve the static app with Python 3.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [COYN](http://127.0.0.1:8000/) in your browser. The `dist/` directory contains the editable HTML, CSS, JavaScript, and assets. No build step is required.

## Run the tests

With Node.js installed, run the following from the repository root.

```sh
node --test tests.js
```

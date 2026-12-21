# Events Specification: `oenexa-docs` (`academy.oenexa.com`)

`oenexa-docs` is a static React/Vite/Nginx educational portal (`academy.oenexa.com`) serving compiled Markdown curriculum, reference documentation, and offline browser Visual Labs.

- **Asynchronous Event Broker:** None (no Kafka, NATS, or backend CloudEvents streams are emitted or consumed by this repository).
- **Blockchain / Node Real-Time Subscriptions:** Real-time block and transaction streams (`subscribeBlocks`, `subscribeNewHeads`) belong to [`oenexa-node`](https://github.com/oenexa/oenexa-node) and are documented in [`api/JSON_RPC_REFERENCE.md`](../api/JSON_RPC_REFERENCE.md).

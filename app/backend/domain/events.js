const { EventEmitter } = require("node:events");
function createEventBus() {
  const bus = new EventEmitter();
  bus.setMaxListeners(200);
  return {
    publish: (event) => bus.emit("event", event),
    subscribe(listener) {
      bus.on("event", listener);
      return () => bus.off("event", listener);
    }
  };
}
module.exports = { createEventBus };
